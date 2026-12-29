# Security

LifeControl++ is intended for one operator. Keep personal data and actual tokens outside this repository.

- Use a unique random ADMIN_TOKEN (32 characters minimum; 64 recommended).
- Use dedicated, least-privilege read-only tokens for source integrations.
- Configure Cloudflare Access and verify retention/backups before importing sensitive data.
- Public HTML and /healthz expose no stored records. /api/* requires the owner token.
- The project does not send emails, execute payments, or change records in connected services.

Please report vulnerabilities privately via the repository's security reporting feature if available, or contact the maintainer without disclosing credentials or personal records in public issues.
