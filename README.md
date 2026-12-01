# Agridoot

Working local agriculture-management application with five account roles: Agridoot, NGO, FPO, CRP and Farmer.

### Email verification for new member accounts

Set `RESEND_API_KEY` and `OTP_FROM_EMAIL` in the Render service environment (or the environment of the local server). Use a sending API key and a sender address on a domain verified in Resend. Restart the service after changing its environment.

NGO, FPO and CRP invitations require a six-digit code delivered to the contact email. The code expires after ten minutes. A new code can be requested after one minute. Farmer accounts use the village-based form.
