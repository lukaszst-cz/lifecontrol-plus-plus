# Security

LifeControl++ is intended for one operator. Keep personal data and actual tokens outside this repository.

- Use a unique random ADMIN_TOKEN (32 characters minimum; 64 recommended).
- Use dedicated, least-privilege read-only tokens for source integrations.
- Configure Cloudflare Access and verify retention/backups before importing sensitive data.
- Public HTML and /healthz expose no stored records. /api/* requires the owner token.
- The project never sends email to arbitrary recipients, executes payments, provisions OCI instances or modifies external data except for explicitly enabled owner notifications and encrypted backup uploads. Notification recipients are fixed in server secrets. Notification text is generic, never includes source data.
- Automatic content analysis is off unless AUTO_AI_ENABLED, a separate Google content token, keyword list and Workers AI are configured. It reads matching plain-text email or Google Docs, and stores the summary for review. Do not process sensitive material without reviewing the provider and consent requirements.
- Use a dedicated random BACKUP_KEY, separate from ADMIN_TOKEN and OAuth encryption. Copies are encrypted with AES-GCM before leaving the Worker. Store the key separately; a lost key makes backups unusable. Never commit decrypted copies.
- The PWA service worker caches only the public shell and icons. It never caches private API responses or stores the owner key. Access to local personal data requires a live connection and the owner key.
- Custom forms, tags, habits, relations and timeline data stay in the owner's Durable Object. JSON exports can contain personal information; protect and validate them. Local decision scores and deadline reminders depend on manually entered values, not professional or legal determinations.
- OCI credentials must belong to a dedicated principal with minimum capacity-report permissions. No instance launch, reservation or deletion route exists.
- Google OAuth uses PKCE, a ten-minute single-use state, selected read-only scopes and AES-GCM encryption for the stored refresh token. Keep the encryption key separately as a Worker secret. Disconnect removes the local OAuth token; revoke access in Google separately. Static tokens must be removed separately.
- AI and OCR are disabled by default; only the explicitly submitted text or image is sent to Workers AI. Never include sensitive personal information unless you have reviewed the provider's data policies.
- Manual export excludes credentials and external records. Archive and history have bounded retention by record count, not a guaranteed backup or erasure policy. Protect local exports. Worker observability is disabled by default to avoid storing OAuth callback parameters.

Please report vulnerabilities privately via the repository's security reporting feature if available, or contact the maintainer without disclosing credentials or personal records in public issues.
