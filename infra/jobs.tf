# Scheduled jobs: EventBridge Scheduler → a small Lambda → POST
# https://<app_domain>/api/cron/<job> with a shared secret. Final failures from
# the scheduler or the Lambda land in one dead-letter queue, and an alarm
# emails var.jobs_alert_email when anything is in it.
#
# Nothing here touches aws_instance.app.

locals {
  cron_function_name = "mandi-${var.environment}-cron-trigger"
  jobs = {
    sweep = {
      name     = "mandi-sweep"
      schedule = "rate(15 minutes)"
      timezone = "UTC"
    }
    "daily-digest" = {
      name     = "mandi-daily-digest"
      schedule = "cron(0 7 * * ? *)"
      timezone = "Africa/Johannesburg"
    }
    # Stage 6b (TP67): one "Match overdue (48 h)" alert per woman.
    "match-overdue" = {
      name     = "mandi-match-overdue"
      schedule = "rate(1 hour)"
      timezone = "UTC"
    }
  }
}

# ── Shared secret (its own secret, so the Lambda can read nothing else) ──
resource "random_password" "cron" {
  length  = 48
  special = false
}

resource "aws_secretsmanager_secret" "cron" {
  name                    = "mandi/${var.environment}/cron"
  description             = "Shared secret for POST /api/cron/[job]"
  recovery_window_in_days = 0
}

resource "aws_secretsmanager_secret_version" "cron" {
  secret_id     = aws_secretsmanager_secret.cron.id
  secret_string = random_password.cron.result
}

# ── Dead-letter queue and alarm ──────────────────────────────
resource "aws_sqs_queue" "jobs_dlq" {
  name                      = "mandi-${var.environment}-jobs-dlq"
  message_retention_seconds = 1209600
  sqs_managed_sse_enabled   = true
}

resource "aws_sns_topic" "jobs_alerts" {
  name = "mandi-${var.environment}-jobs-alerts"
}

resource "aws_sns_topic_subscription" "jobs_alerts_email" {
  topic_arn = aws_sns_topic.jobs_alerts.arn
  protocol  = "email"
  endpoint  = var.jobs_alert_email
}

resource "aws_cloudwatch_metric_alarm" "jobs_dlq" {
  alarm_name          = "mandi-${var.environment}-jobs-dlq"
  alarm_description   = "A scheduled job (mandi-sweep, mandi-daily-digest or mandi-match-overdue) failed after its retries. See the ${local.cron_function_name} logs and /admin/checks."
  namespace           = "AWS/SQS"
  metric_name         = "ApproximateNumberOfMessagesVisible"
  statistic           = "Maximum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 0
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.jobs_alerts.arn]

  dimensions = { QueueName = aws_sqs_queue.jobs_dlq.name }
}

# ── Lambda ───────────────────────────────────────────────────
data "archive_file" "cron_trigger" {
  type        = "zip"
  source_file = "${path.module}/lambda/cron-trigger/index.mjs"
  output_path = "${path.module}/.build/cron-trigger.zip"
}

data "aws_iam_policy_document" "lambda_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "cron_trigger" {
  name               = local.cron_function_name
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
}

resource "aws_cloudwatch_log_group" "cron_trigger" {
  name              = "/aws/lambda/${local.cron_function_name}"
  retention_in_days = 14
}

data "aws_iam_policy_document" "cron_trigger" {
  statement {
    sid       = "Logs"
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.cron_trigger.arn}:*"]
  }

  statement {
    sid       = "ReadCronSecret"
    actions   = ["secretsmanager:GetSecretValue"]
    resources = [aws_secretsmanager_secret.cron.arn]
  }

  statement {
    sid       = "DeadLetter"
    actions   = ["sqs:SendMessage"]
    resources = [aws_sqs_queue.jobs_dlq.arn]
  }
}

resource "aws_iam_role_policy" "cron_trigger" {
  name   = local.cron_function_name
  role   = aws_iam_role.cron_trigger.id
  policy = data.aws_iam_policy_document.cron_trigger.json
}

resource "aws_lambda_function" "cron_trigger" {
  function_name    = local.cron_function_name
  description      = "POSTs scheduled jobs to https://${var.app_domain}/api/cron/<job>"
  role             = aws_iam_role.cron_trigger.arn
  runtime          = "nodejs22.x"
  architectures    = ["arm64"]
  handler          = "index.handler"
  filename         = data.archive_file.cron_trigger.output_path
  source_code_hash = data.archive_file.cron_trigger.output_base64sha256
  memory_size      = 128
  timeout          = 60

  environment {
    variables = {
      CRON_BASE_URL   = "https://${var.app_domain}/api/cron"
      CRON_SECRET_ARN = aws_secretsmanager_secret.cron.arn
    }
  }

  dead_letter_config {
    target_arn = aws_sqs_queue.jobs_dlq.arn
  }

  depends_on = [aws_iam_role_policy.cron_trigger, aws_cloudwatch_log_group.cron_trigger]
}

resource "aws_lambda_function_event_invoke_config" "cron_trigger" {
  function_name                = aws_lambda_function.cron_trigger.function_name
  maximum_retry_attempts       = 2
  maximum_event_age_in_seconds = 900
}

# ── EventBridge Scheduler ────────────────────────────────────
data "aws_iam_policy_document" "scheduler_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["scheduler.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [data.aws_caller_identity.current.account_id]
    }
  }
}

resource "aws_iam_role" "scheduler" {
  name               = "mandi-${var.environment}-scheduler"
  assume_role_policy = data.aws_iam_policy_document.scheduler_assume.json
}

data "aws_iam_policy_document" "scheduler" {
  statement {
    sid       = "InvokeCronTrigger"
    actions   = ["lambda:InvokeFunction"]
    resources = [aws_lambda_function.cron_trigger.arn]
  }

  statement {
    sid       = "DeadLetter"
    actions   = ["sqs:SendMessage"]
    resources = [aws_sqs_queue.jobs_dlq.arn]
  }
}

resource "aws_iam_role_policy" "scheduler" {
  name   = "mandi-${var.environment}-scheduler"
  role   = aws_iam_role.scheduler.id
  policy = data.aws_iam_policy_document.scheduler.json
}

resource "aws_scheduler_schedule" "jobs" {
  for_each = local.jobs

  name                         = each.value.name
  description                  = "POST /api/cron/${each.key}"
  schedule_expression          = each.value.schedule
  schedule_expression_timezone = each.value.timezone

  flexible_time_window {
    mode = "OFF"
  }

  target {
    arn      = aws_lambda_function.cron_trigger.arn
    role_arn = aws_iam_role.scheduler.arn
    input    = jsonencode({ job = each.key })

    retry_policy {
      maximum_retry_attempts       = 2
      maximum_event_age_in_seconds = 900
    }

    dead_letter_config {
      arn = aws_sqs_queue.jobs_dlq.arn
    }
  }

  depends_on = [aws_iam_role_policy.scheduler]
}
