'use strict';

const fs = require('node:fs');
const path = require('node:path');
const LOGO_CID = 'appofasi-logo@appofasi.gr';
// This small copy of the site's wordmark is included in the backend image
// (which copies src/, not public/). It is embedded, with no tracking request.
const LOGO_PATH = path.join(__dirname, 'email-assets', 'appofasi-logo.png');
const logo = (() => {
  try { return fs.readFileSync(LOGO_PATH); }
  catch { return null; } // A missing cosmetic asset must never stop sign-in.
})();

function buildEmailCodeMessage(copy, code, language) {
  const wordmark = logo
    ? '<img src="cid:' + LOGO_CID + '" alt="Appofasi" width="160" height="38" style="display:block;width:160px;height:38px;max-width:100%;margin:0 auto;border:0;color:#252627;font-family:Arial,sans-serif;font-size:26px;font-weight:bold;">'
    : '<span style="font-size:27px;font-weight:bold;color:#252627;">Appofasi<span style="color:#80462f;">.</span></span>';
  return {
    subject: copy.subject(code),
    text: [copy.heading, '', copy.intro, '', code, '', copy.expiry, copy.newAccount, '', copy.security, copy.ignore, '', 'Appofasi · appofasi.gr'].join('\n'),
    html: `<!doctype html>
<html lang="${language}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${copy.heading}</title></head>
<body style="margin:0;padding:0;background:#f7f5f0;color:#252627;font-family:Arial,Helvetica,sans-serif;-webkit-text-size-adjust:100%;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f5f0;">
<tr><td align="center" style="padding:24px 12px 30px;">
<!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #dcd8d0;border-radius:12px;border-collapse:separate;">
<tr><td align="center" style="padding:28px 20px 24px;border-bottom:1px solid #dcd8d0;border-radius:12px 12px 0 0;background:#ffffff;">
${wordmark}
</td></tr>
<tr><td style="padding:28px 24px 12px;text-align:center;">
<h1 style="font-size:25px;line-height:1.28;margin:0 0 14px;font-weight:700;color:#252627;">${copy.heading}</h1>
<p style="font-size:16px;line-height:1.55;margin:0 0 22px;color:#434442;">${copy.intro}</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:separate;">
<tr><td align="center" bgcolor="#F1EEE8" style="padding:19px 6px;border:1px solid #dcd8d0;border-radius:9px;color:#80462f;text-align:center;">
<span dir="ltr" style="display:inline-block;font-size:36px;font-weight:700;line-height:1.2;font-family:Consolas,'Courier New',monospace;letter-spacing:5px;color:#80462f;white-space:nowrap;">${code}</span>
</td></tr></table>
<p style="margin:16px 0 0;font-size:14px;line-height:1.55;font-weight:600;color:#49352c;">${copy.expiry}</p>
<p style="margin:13px 0 0;font-size:14px;line-height:1.55;color:#555652;">${copy.newAccount}</p>
</td></tr>
<tr><td style="padding:12px 24px 24px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;">
<tr><td style="padding:16px;background:#f7f5f0;border-radius:8px;border-left:3px solid #80462f;">
<p style="margin:0 0 7px;font-size:14px;line-height:1.5;font-weight:bold;color:#49352c;">${copy.security}</p>
<p style="margin:0;font-size:13px;line-height:1.55;color:#555652;">${copy.ignore}</p>
</td></tr></table>
</td></tr>
<tr><td align="center" style="padding:16px 20px;border-top:1px solid #dcd8d0;font-size:12px;line-height:1.5;color:#555652;">
<strong style="color:#252627;">Appofasi</strong> · appofasi.gr
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body></html>`,
    ...(logo ? { attachments: [{
      filename: 'appofasi-logo.png',
      content: logo,
      contentType: 'image/png',
      contentDisposition: 'inline',
      cid: LOGO_CID,
    }] } : {}),
  };
}

module.exports = { buildEmailCodeMessage };
