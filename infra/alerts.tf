# Team alerts to Slack #pilot-alerts through a Make scenario (Stage 6a).
# The secret holds the Make custom webhook URL as a plain string:
#   https://hook.<zone>.make.com/<token>
# Anyone with the URL can post to the channel, so Terraform creates the secret
# but never its value. Put the value by hand:
#   aws secretsmanager put-secret-value --secret-id mandi/staging/make-alerts \
#     --secret-string 'https://hook.eu1.make.com/...'
resource "aws_secretsmanager_secret" "make_alerts" {
  name                    = "mandi/${var.environment}/make-alerts"
  description             = "Make webhook URL for #pilot-alerts"
  recovery_window_in_days = 0
}
