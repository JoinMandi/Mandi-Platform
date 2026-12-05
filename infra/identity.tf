resource "aws_cognito_user_pool" "main" {
  name = "mandi-${var.environment}"

  username_attributes      = ["email"]
  auto_verified_attributes = ["email"]

  # OPTIONAL: Cognito asks for a TOTP code only from accounts that have one
  # turned on. Members choose (Me, Extra security); staff (admin, clinician,
  # superadmin) are made to set one up by the app at sign-in, and the admin
  # gate still requires SOFTWARE_TOKEN_MFA in the session. TOTP stays the only
  # method: no sms_configuration, no email MFA. Updated in place.
  mfa_configuration = "OPTIONAL"

  software_token_mfa_configuration {
    enabled = true
  }

  password_policy {
    minimum_length    = 12
    require_lowercase = true
    require_uppercase = true
    require_numbers   = true
    require_symbols   = false
  }

  account_recovery_setting {
    recovery_mechanism {
      name     = "verified_email"
      priority = 1
    }
  }

  admin_create_user_config {
    # Members self-register; staff are created by a superadmin through the app.
    allow_admin_create_user_only = false
  }

  email_configuration {
    email_sending_account = "COGNITO_DEFAULT"
  }

  verification_message_template {
    default_email_option = "CONFIRM_WITH_CODE"
  }
}

resource "aws_cognito_user_pool_client" "web" {
  name         = "mandi-${var.environment}-web"
  user_pool_id = aws_cognito_user_pool.main.id

  generate_secret = true

  allowed_oauth_flows_user_pool_client = true
  allowed_oauth_flows                  = ["code"]
  allowed_oauth_scopes                 = ["openid", "email", "profile"]
  supported_identity_providers         = ["COGNITO"]

  callback_urls = ["https://${var.app_domain}/auth/callback"]
  logout_urls   = ["https://${var.app_domain}/auth/logged-out"]

  prevent_user_existence_errors = "ENABLED"
  enable_token_revocation       = true

  # Stage 5a native sign-in: the app server calls InitiateAuth with
  # USER_PASSWORD_AUTH (with SECRET_HASH) from Mandi's own /signin page. The
  # other three are the flows Cognito gave this client when none were listed,
  # kept so the hosted UI and refresh behave as before. Updated in place.
  explicit_auth_flows = [
    "ALLOW_USER_PASSWORD_AUTH",
    "ALLOW_USER_SRP_AUTH",
    "ALLOW_REFRESH_TOKEN_AUTH",
    "ALLOW_CUSTOM_AUTH",
  ]

  # Minutes a challenge session lasts (default 3). Setting up an authenticator
  # app at first sign-in takes longer than 3 minutes. Matches the 10-minute
  # mandi_signin cookie. Updated in place.
  auth_session_validity = 10
}

resource "aws_cognito_user_pool_domain" "main" {
  domain       = "mandi-${var.environment}-${random_id.suffix.hex}"
  user_pool_id = aws_cognito_user_pool.main.id
}

resource "aws_cognito_user_group" "roles" {
  for_each = toset(["member", "clinician", "admin", "superadmin"])

  name         = each.value
  user_pool_id = aws_cognito_user_pool.main.id
  description  = "Mandi ${each.value} group"
}
