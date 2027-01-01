#!/usr/bin/env node
// DRY CHECK for the Shouq SIP phone line. Prints the request that would be sent to ElevenLabs
// and sends NOTHING. Credentials are never read here: they are entered in the ElevenLabs dashboard.
//   node scripts/voice-phone-plan.mjs --trunk sip.example.com
const args = process.argv.slice(2);
const i = args.indexOf('--trunk');
const trunk = i >= 0 ? (args[i + 1] || '') : '';
const phone = '+96522091914';
const agent = 'agent_1701m1gcrccrethae9y3nyv1e116';
const problems = [];
if (!/^\+965\d{8}$/.test(phone)) problems.push('phone is not a Kuwaiti E.164 number');
if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(trunk)) problems.push('--trunk must be a host name, for example sip.example.com (no scheme, no port)');
if (problems.length) {
  console.log('PLAN_BLOCKED');
  for (const p of problems) console.log(' - ' + p);
  process.exit(1);
}
const request = {
  provider: 'sip_trunk',
  phone_number: phone,
  label: 'Sporta shop line',
  agent_id: agent,
  outbound_trunk_config: { address: trunk, transport: 'tls', media_encryption: 'allowed', credentials: '<set in the ElevenLabs dashboard>' },
  inbound_trunk_config: { allowed_numbers: '<owner to list>', credentials: '<set in the ElevenLabs dashboard>' },
};
console.log('PLAN_OK nothing was sent');
console.log(JSON.stringify(request, null, 2));
