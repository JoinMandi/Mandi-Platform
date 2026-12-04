data "aws_iam_policy_document" "ec2_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ec2.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "instance" {
  name               = "mandi-${var.environment}-instance"
  assume_role_policy = data.aws_iam_policy_document.ec2_assume.json
}

resource "aws_iam_role_policy_attachment" "ssm_core" {
  role       = aws_iam_role.instance.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

data "aws_iam_policy_document" "instance" {
  statement {
    sid       = "ReadAppSecret"
    actions   = ["secretsmanager:GetSecretValue"]
    resources = [aws_secretsmanager_secret.app.arn]
  }

  statement {
    sid       = "MediaObjects"
    actions   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
    resources = ["${aws_s3_bucket.media.arn}/*"]
  }

  statement {
    sid       = "MediaList"
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.media.arn]
  }

  statement {
    sid       = "Logs"
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.app.arn}:*"]
  }

  statement {
    sid       = "EcrAuth"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"]
  }

  statement {
    sid       = "EcrPull"
    actions   = ["ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer", "ecr:BatchCheckLayerAvailability"]
    resources = [aws_ecr_repository.app.arn]
  }

  # SES v2 SendEmail as hello@joinmandi.com only. ses:FromAddress is the bare
  # address (the display name has its own key, ses:FromDisplayName, left open),
  # so it matches every email's sender, "Mandi <hello@joinmandi.com>". SES authorises the
  # identities (sender, and recipients while in the sandbox) and the
  # configuration set (joinmandi.com's default, my-first-configuration-set).
  statement {
    sid     = "SendEmail"
    actions = ["ses:SendEmail"]
    resources = [
      "arn:aws:ses:${var.region}:${data.aws_caller_identity.current.account_id}:identity/*",
      "arn:aws:ses:${var.region}:${data.aws_caller_identity.current.account_id}:configuration-set/*",
    ]
    condition {
      test     = "StringEquals"
      variable = "ses:FromAddress"
      values   = ["hello@joinmandi.com"]
    }
  }

  # The app checks /api/cron/[job] against this secret (infra/jobs.tf).
  statement {
    sid       = "ReadCronSecret"
    actions   = ["secretsmanager:GetSecretValue"]
    resources = [aws_secretsmanager_secret.cron.arn]
  }

  # Paystack test key and plan code (infra/payments.tf).
  statement {
    sid       = "ReadPaystackSecret"
    actions   = ["secretsmanager:GetSecretValue"]
    resources = [aws_secretsmanager_secret.paystack.arn]
  }

  # Make webhook URL for #pilot-alerts (infra/alerts.tf).
  statement {
    sid       = "ReadMakeAlertsSecret"
    actions   = ["secretsmanager:GetSecretValue"]
    resources = [aws_secretsmanager_secret.make_alerts.arn]
  }

  # seed-staff runs on the instance; staging test accounts are synthetic.
  statement {
    sid = "StaffAccounts"
    actions = [
      "cognito-idp:AdminCreateUser",
      "cognito-idp:AdminAddUserToGroup",
      # Stage 5: removes her new account if keeping her data in it failed.
      "cognito-idp:AdminDeleteUser",
      "cognito-idp:AdminGetUser",
      "cognito-idp:AdminListUserGroups",
      "cognito-idp:AdminSetUserPassword",
      # Me, Extra security: a member turns her sign-in code off.
      "cognito-idp:AdminSetUserMFAPreference",
      # Stage 5: the welcome email's link marks her email address verified.
      "cognito-idp:AdminUpdateUserAttributes",
      "cognito-idp:DescribeUserPool",
      "cognito-idp:ListUsers",
    ]
    resources = [aws_cognito_user_pool.main.arn]
  }
}

resource "aws_iam_role_policy" "instance" {
  name   = "mandi-${var.environment}-instance"
  role   = aws_iam_role.instance.id
  policy = data.aws_iam_policy_document.instance.json
}

resource "aws_iam_instance_profile" "instance" {
  name = "mandi-${var.environment}-instance"
  role = aws_iam_role.instance.name
}

resource "aws_instance" "app" {
  ami                         = data.aws_ami.al2023.id
  instance_type               = var.instance_type
  subnet_id                   = data.aws_subnets.default.ids[0]
  vpc_security_group_ids      = [aws_security_group.app.id]
  iam_instance_profile        = aws_iam_instance_profile.instance.name
  associate_public_ip_address = false

  user_data_replace_on_change = true
  user_data = templatefile("${path.module}/templates/user-data.sh.tftpl", {
    region      = var.region
    environment = var.environment
    app_domain  = var.app_domain
    secret_arn  = aws_secretsmanager_secret.app.arn
    ecr_repo    = aws_ecr_repository.app.repository_url
    log_group   = aws_cloudwatch_log_group.app.name
  })

  root_block_device {
    volume_size = 20
    volume_type = "gp3"
    encrypted   = true
  }

  metadata_options {
    http_endpoint = "enabled"
    http_tokens   = "required"
  }

  tags = { Name = "mandi-${var.environment}" }

  # A newer AL2023 AMI would otherwise replace the running instance on the
  # next apply. Replacing it is a deliberate step, not a side effect.
  lifecycle {
    ignore_changes = [ami, user_data, associate_public_ip_address]
  }

  depends_on = [
    aws_secretsmanager_secret_version.app,
    aws_cloudwatch_log_group.app,
    aws_iam_role_policy.instance,
  ]
}

resource "aws_eip" "app" {
  domain = "vpc"
}

resource "aws_eip_association" "app" {
  instance_id   = aws_instance.app.id
  allocation_id = aws_eip.app.id
}
