// Creates a TEST-MODE Stripe Checkout Session for the byjarrod The Produced Campaign $1,250 deposit.
// Uses the Purple Spider Agency Stripe account. Jarrod adds the PSA TEST key himself as
// STRIPE_SECRET_KEY (or STRIPE_TEST_SECRET_KEY) on Vercel project fix, Preview.
// Never log or print the key. Do not use a Jarvis key or a hardcoded price ID from another account.

const DEPOSIT_CENTS = 125000;
const PRODUCT_NAME = 'byjarrod \u2014 The Produced Campaign (deposit)';

function allowedOrigin(req) {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  const ok = host === 'byjarrod.com' || host === 'www.byjarrod.com' || /^[a-z0-9-]+\.vercel\.app$/.test(host) || local;
  if (ok) return (local ? 'http://' : 'https://') + host;
  if (process.env.VERCEL_URL) return 'https://' + process.env.VERCEL_URL;
  return null;
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch (e) { return {}; } }
  return {};
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Method not allowed' }); }

  const key = process.env.STRIPE_SECRET_KEY || process.env.STRIPE_TEST_SECRET_KEY || '';
  if (!key) return res.status(503).json({ error: 'Checkout is not configured yet.' });
  if (!key.startsWith('sk_test_') && !key.startsWith('rk_test_')) {
    return res.status(503).json({ error: 'Checkout is restricted to Stripe test mode. A non-test key is configured, so no session was created.' });
  }

  const body = await readBody(req);
  const date = String(body.date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(Date.parse(date))) return res.status(400).json({ error: 'Please choose a preferred shoot date.' });
  if (body.agree !== true) return res.status(400).json({ error: 'Please agree to the terms to continue.' });

  const origin = allowedOrigin(req);
  if (!origin) return res.status(400).json({ error: 'Unknown host.' });

  // Success and cancel stay on this request origin (fix preview or byjarrod.com). Never send customers to a Jarvis or PSA URL.
  const description = 'Pay the $1,250 deposit to lock in the shoot date you picked on the call. The other $1,250 is due before delivery. Preferred date: ' + date + '.';

  const p = new URLSearchParams();
  p.set('mode', 'payment');
  p.set('submit_type', 'book');
  p.set('success_url', origin + '/session/success/?session_id={CHECKOUT_SESSION_ID}');
  p.set('cancel_url', origin + '/session/deposit/');
  p.set('line_items[0][quantity]', '1');
  p.set('line_items[0][price_data][currency]', 'usd');
  p.set('line_items[0][price_data][unit_amount]', String(DEPOSIT_CENTS));
  p.set('line_items[0][price_data][product_data][name]', PRODUCT_NAME);
  p.set('line_items[0][price_data][product_data][description]', description);
  p.set('billing_address_collection', 'auto');
  p.set('phone_number_collection[enabled]', 'true');
  // Required terms acknowledgement collected on the hosted Checkout page.
  p.set('custom_fields[0][key]', 'terms_agreement');
  p.set('custom_fields[0][type]', 'dropdown');
  p.set('custom_fields[0][label][type]', 'custom');
  p.set('custom_fields[0][label][custom]', 'I agree to the byjarrod session terms');
  p.set('custom_fields[0][optional]', 'false');
  p.set('custom_fields[0][dropdown][options][0][label]', 'I agree');
  p.set('custom_fields[0][dropdown][options][0][value]', 'agree');
  p.set('custom_text[submit][message]', 'byjarrod The Produced Campaign. Terms: ' + origin + '/session/terms/');
  p.set('custom_text[after_submit][message]', 'Your $1,250 deposit books your date. The other $1,250 is due before delivery.');
  p.set('metadata[brand]', 'byjarrod');
  p.set('metadata[package]', 'produced-campaign');
  p.set('metadata[source]', 'byjarrod.com/session');
  p.set('metadata[preferred_shoot_date]', date);
  p.set('metadata[terms_accepted]', 'true');
  p.set('payment_intent_data[metadata][brand]', 'byjarrod');
  p.set('payment_intent_data[metadata][package]', 'produced-campaign');
  p.set('payment_intent_data[metadata][source]', 'byjarrod.com/session');
  p.set('payment_intent_data[metadata][preferred_shoot_date]', date);
  p.set('payment_intent_data[metadata][terms_accepted]', 'true');
  p.set('payment_intent_data[description]', PRODUCT_NAME);
  // Card statements show the PSA account prefix, then "* ", then this suffix. Complete descriptor max is 22 characters; Stripe truncates if needed. See docs.stripe.com/get-started/account/statement-descriptors
  p.set('payment_intent_data[statement_descriptor_suffix]', 'BYJARROD');

  try {
    const r = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: p.toString(),
    });
    const data = await r.json();
    if (!r.ok || !data.url) {
      console.error('stripe checkout error', r.status, data && data.error && data.error.type);
      return res.status(502).json({ error: 'Could not start checkout. Please try again.' });
    }
    return res.status(200).json({ url: data.url });
  } catch (e) {
    console.error('stripe checkout request failed');
    return res.status(502).json({ error: 'Could not start checkout. Please try again.' });
  }
};
