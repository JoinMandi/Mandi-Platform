# Paystack, test mode only (Stage 3a). The secret holds, as JSON:
#   {"secret_key": "sk_test_…", "plan_code": "PLN_…"}
# Terraform creates the secret but never its value, so the key is not in state.
# Put the value by hand:
#   aws secretsmanager put-secret-value --secret-id mandi/staging/paystack \
#     --secret-string file://paystack.json
# The app refuses any key that is not sk_test_.
resource "aws_secretsmanager_secret" "paystack" {
  name                    = "mandi/${var.environment}/paystack"
  description             = "Paystack test-mode secret key and plan code"
  recovery_window_in_days = 0
}
