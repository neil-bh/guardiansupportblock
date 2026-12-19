// SPDX-License-Identifier: AGPL-3.0-only
// The Sponsor page. Giving is a plain link to a platform the owner has chosen (FUNDING_URL, https only). Nothing here
// takes payment details, loads a payment script or counts clicks. With no address set, the page says plainly that there
// is nothing to give yet and where help is useful.

// The funding address, or '' when none is set or it is not a plain https address (no credentials in it, no spaces).
export function fundingUrl(env) {
  const v = String((env && env.FUNDING_URL) || '').trim();
  if (!/^https:\/\/[^\s"'<>]+$/.test(v)) return '';
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && u.hostname.includes('.') && !u.username && !u.password ? u.href : '';
  } catch (e) { return ''; }
}

// An address that is shown as a link only when it is a plain https address (used for EXTERNAL_STATUS_URL too).
export const httpsUrl = (value) => fundingUrl({ FUNDING_URL: value });

export function sponsorMain({ env, esc, out, sourceUrl }) {
  const url = fundingUrl(env);
  const host = url ? new URL(url).hostname : '';
  const help = '<h2 id="help">Other ways to help</h2><ul><li><a href="/apply">Review reports</a>, after reading the <a href="/moderators/handbook">handbook</a>.</li>' +
    '<li>Report a channel or video through an app that uses the list.</li>' +
    '<li>Fix or improve the code and the docs in the ' + out(sourceUrl, 'repository') + '.</li>' +
    '<li>Tell another parent.</li></ul>';
  if (!url) {
    return '<p class="lead">GuardianSupportBlock is free for families, and it runs at almost no cost.</p>' +
      '<div class="card"><h2>Nothing to give yet</h2><p>The service runs on Cloudflare\'s free tier, so its running costs are close to nothing. Reviewers are volunteers and are not paid. ' +
      'There is nothing to donate to at the moment, and no money is being asked for.</p></div>' + help +
      '<h2 id="rules">If that changes</h2><p>Giving would not buy any say over what is listed. It would be a plain link to a page run by the platform, never a form on this site.</p>';
  }
  return '<p class="lead">GuardianSupportBlock is free for families. If you would like to help with its upkeep, you can give through a page run by the platform below.</p>' +
    '<div class="card sponsor"><h2>Support the project</h2><p>Today the service runs on Cloudflare\'s free tier, so running costs are close to nothing. Money, if you give any, goes towards the owner\'s time and towards any costs if the service outgrows the free tier.</p>' +
    '<p><a class="btn" href="' + esc(url) + '" rel="noopener noreferrer">Support on ' + esc(host) + '</a></p>' +
    '<p class="note">This opens ' + esc(host) + ' in your browser. Payment is handled there, never on this site, and this site does not know whether you gave.</p></div>' +
    '<h2 id="rules">What giving does not do</h2><ul><li>It does not buy any say over what is listed.</li><li>Reviewers are volunteers and are not paid from it.</li>' +
    '<li>The list stays free to use under CC BY-SA 4.0, and the service stays free for families.</li></ul>' + help;
}
