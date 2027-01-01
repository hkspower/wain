# Shouq voice agent: phone line setup (SIP)

Status: BUILD ONLY. Nothing here has been sent to ElevenLabs. No calls are placed.

## Waiting for the owner
1. SIP trunk address from the carrier (for example `sip.yourcarrier.com`).
2. SIP username and password: entered in the ElevenLabs dashboard (Phone numbers), never in chat or in git.
3. Consent: which customers Shouq may call, and whether they agreed.

## Steps (after the above)
1. Run the dry check: `node scripts/voice-phone-plan.mjs --trunk <address>` (prints the request, sends nothing).
2. In ElevenLabs: Phone numbers > Import a SIP trunk number. Number `+96522091914`, label `Sporta shop line`, agent `agent_1701m1gcrccrethae9y3nyv1e116` (Shouq).
3. Set inbound callers to allowed numbers only, until the owner approves open inbound.
4. Place ONE test call to the owner's own phone before any customer call.

## Limits
- Outbound calls spend credits. About 54,000 characters remained on 2026-01-01; check `account_get_usage` before each batch.
- No outbound call to a customer without the consent rule above.
