# Paystack, test mode only (Stage 3). The secret holds, as JSON:
#   {"secret_key": "sk_test_…", "plan_codes": {"A": "PLN_…", "B": "PLN_…"}}
# Plan A is R99 a month and plan B R149, by price group
# (src/lib/domain/price-group.ts).
# Terraform creates the secret but never its value, so the key is not in state.
# Put the value by hand:
#   aws secretsmanager put-secret-value --secret-id mandi/staging/paystack \
#     --secret-string file://paystack.json
# The app refuses any key that is not sk_test_. The webhook signature is
# checked with the same secret key, so there is no separate webhook secret.
resource "aws_secretsmanager_secret" "paystack" {
  name                    = "mandi/${var.environment}/paystack"
  description             = "Paystack test-mode secret key and plan codes"
  recovery_window_in_days = 0
}
