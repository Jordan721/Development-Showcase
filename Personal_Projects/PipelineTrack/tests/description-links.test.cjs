const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const context = vm.createContext({URL});
for (const file of ['data/catalog.js', 'core/utils.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../javascript', file), 'utf8'), context);
}

test('description web addresses become external links in paragraphs, lists, and headings', () => {
  const text = 'Apply here:\nhttps://jobs.example.com/apply?a=1&b=2\n\n- More: www.example.com/careers\n- Help: http://example.com/help';
  const html = context.formatJobDescription(text);
  assert.equal((html.match(/class="job-description-link"/g) || []).length, 3);
  assert.match(html, /href="https:\/\/jobs.example.com\/apply\?a=1&amp;b=2"/);
  assert.match(html, /href="https:\/\/www.example.com\/careers"/);
  assert.equal((html.match(/target="_blank" rel="noopener noreferrer"/g) || []).length, 3);
  assert.match(html, /<h4>Apply here:<\/h4>/);
  assert.match(html, /<ul><li>More:/);
});

test('trailing punctuation and surrounding parentheses stay outside links while balanced URL paths survive', () => {
  const html = context.linkJobDescriptionText('See (https://example.com/role). Then https://example.com/Role_(job), and www.example.com!');
  assert.match(html, /href="https:\/\/example.com\/role"/);
  assert.match(html, /role<\/a>\)\. Then/);
  assert.match(html, /href="https:\/\/example.com\/Role_\(job\)"/);
  assert.match(html, /Role_\(job\)<\/a>, and/);
  assert.match(html, /www.example.com<\/a>!/);
});

test('skill highlighting stays outside URL markup and does not corrupt query strings or paths', () => {
  const html = context.formatJobDescription('Use Python and SQL. Apply: https://example.com/Python?skill=SQL&role=developer', ['Python'], ['SQL']);
  assert.match(html, /<mark class="kw-match">Python<\/mark>/);
  assert.match(html, /<mark class="kw-gap">SQL<\/mark>/);
  const anchor = html.match(/<a\b[^>]+>[^<]*<\/a>/)[0];
  assert.match(anchor, /href="https:\/\/example.com\/Python\?skill=SQL&amp;role=developer"/);
  assert.ok(!anchor.includes('<mark'));
});

test('untrusted markup and non-web schemes remain escaped plain text', () => {
  const html = context.formatJobDescription('<img src=x onerror=alert(1)> javascript:alert(1) data:text/html,bad file:///tmp/private ftp://example.com\nhttps://example.com/" onclick="bad');
  assert.ok(!html.includes('<img'));
  assert.match(html, /&lt;img/);
  assert.ok(!html.includes('href="javascript:'));
  assert.ok(!html.includes('href="data:'));
  assert.ok(!html.includes('href="file:'));
  assert.ok(!html.includes('href="ftp:'));
  assert.ok(!html.includes(' onclick="bad'));
  assert.match(html, /&quot; onclick=&quot;bad/);
});

test('invalid hosts, embedded domain fragments, and descriptions without URLs remain text', () => {
  for (const text of ['https://', 'https://?', 'email@www.example.com', 'javascript:https://example.com', 'No description links.']) {
    assert.ok(!context.formatJobDescription(text).includes('<a '), text);
  }
  assert.equal(context.formatJobDescription(''), '<p>No description provided.</p>');
});
