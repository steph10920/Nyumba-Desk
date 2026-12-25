# Turning on automatic messages
If Settings already shows a working sender, do NOT deploy over it.

1. In Supabase, open Edge Functions and add these secrets:
   - SENDER_USER_IDS: user IDs allowed to send, comma separated (Authentication → Users)
   - COMPANY_NAME
   - WhatsApp: WA_TOKEN, WA_PHONE_ID, WA_API_VERSION (as shown on Meta's API setup page, like vNN.0)
   - Email (resend.com): RESEND_API_KEY, EMAIL_FROM (an address on a domain you verified there)
2. Deploy: `npx supabase functions deploy send-whatsapp` and `npx supabase functions deploy send-email`
3. In WhatsApp Manager create templates in English (code `en`):
   - tenant_welcome: {{1}} name, {{2}} company
   - tenancy_details: {{1}} name, {{2}} rent, {{3}} start date

These functions read the secrets above, not the Advanced fields on the Settings page.
