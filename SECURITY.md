# Security

LifeControl++ is intended for one operator. Keep personal data and actual tokens outside this repository.

- Use a unique random ADMIN_TOKEN (32 characters minimum; 64 recommended).
- Use dedicated, least-privilege read-only tokens for source integrations.
- Configure Cloudflare Access and verify retention/backups before importing sensitive data.
- Public HTML and /healthz expose no stored records. /api/* requires the owner token.
- The project does not send emails, execute payments, or change records in connected services.
- Google OAuth uses PKCE, a ten-minute single-use state, selected read-only scopes and AES-GCM encryption for the stored refresh token. Keep the encryption key separately as a Worker secret. Disconnect removes the local OAuth token; revoke access in Google separately. Static tokens must be removed separately.
- AI and OCR are disabled by default; only the explicitly submitted text or image is sent to Workers AI. Never include sensitive personal information unless you have reviewed the provider's data policies.
- Manual export excludes credentials and external records. Archive and history have bounded retention by record count, not a guaranteed backup or erasure policy. Protect local exports. Worker observability is disabled by default to avoid storing OAuth callback parameters.

Please report vulnerabilities privately via the repository's security reporting feature if available, or contact the maintainer without disclosing credentials or personal records in public issues.
