const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function setup() {
  const elements = new Map();
  const downloads = [];
  const opened = [];
  let destroyed = 0;
  let rendered = 0;
  const document = {
    activeElement: null,
    createElement(tag) {
      return {
        tag, children: [], textContent: '', isConnected: true, style: {}, clientWidth: 400,
        append(...children) { this.children.push(...children); },
        replaceChildren() { this.children = []; },
        setAttribute() {}, getContext() { return {}; },
        focus() { document.activeElement = this; },
        click() { downloads.push(this); },
        attachShadow() { this.shadowRoot = document.createElement('shadow-root'); return this.shadowRoot; },
        querySelectorAll() { return this.children; }
      };
    },
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, this.createElement('div'));
      return elements.get(id);
    }
  };
  const close = document.createElement('button');
  document.getElementById('modal-document-preview').querySelector = () => close;
  const context = vm.createContext({
    document, Blob, atob,
    openModal: id => opened.push(id),
    closeModal: () => context.closeVaultPreview(),
    loadOptionalAsset: async () => {},
    ResizeObserver: class { observe() {} disconnect() {} },
    docx: {
      renderAsync: async (blob, pages, styles, options) => {
        context.wordOptions = options;
        const page = document.createElement('section');
        page.offsetWidth = 800;
        page.textContent = 'Formatted Word page';
        pages.append(page);
      }
    },
    pdfjsLib: {
      GlobalWorkerOptions: {},
      getDocument: () => ({
        destroy: async () => { destroyed++; },
        promise: Promise.resolve({
          numPages: 2,
          getPage: async () => ({
            getViewport: () => ({ width: 900, height: 1200 }),
            render: () => { rendered++; return { promise: Promise.resolve() }; },
            getTextContent: async () => ({ items: [{ str: '<Page text>', hasEOL: true }] }),
            cleanup() {}
          })
        })
      })
    }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../javascript/views/resume.js'), 'utf8'), context);
  return { context, document, downloads, opened, counts: () => ({ destroyed, rendered }) };
}

const file = (type, text = 'Hello <reader>') => ({
  name: `Document.${type}`, fileType: type,
  dataUrl: 'data:application/octet-stream;base64,' + Buffer.from(text).toString('base64')
});

test('View reads TXT safely in a modal; only Download triggers a download', async () => {
  const { context, document, downloads, opened } = setup();
  await context.openVaultPreview(file('txt'));
  assert.deepEqual(opened, ['modal-document-preview']);
  const paper = document.getElementById('document-preview-body').children[0];
  assert.equal(paper.textContent, 'Hello <reader>');
  assert.equal(downloads.length, 0);
  document.getElementById('document-preview-download').onclick();
  assert.equal(downloads[0].download, 'Document.txt');
});

test('DOCX renders isolated formatted pages and scales them to fit the reader', async () => {
  const { context, document } = setup();
  await context.openVaultPreview(file('docx'));
  const host = document.getElementById('document-preview-body').children[0];
  const pages = host.shadowRoot.children[1];
  assert.equal(pages.children[0].textContent, 'Formatted Word page');
  assert.equal(pages.style.zoom, .5);
  assert.equal(context.wordOptions.ignoreWidth, false);
  assert.equal(context.wordOptions.ignoreFonts, false);
  assert.equal(context.wordOptions.renderHeaders, true);
  assert.equal(context.wordOptions.renderAltChunks, false);
  assert.match(document.getElementById('document-preview-status').textContent, /Page layout and formatting/);
});

test('PDF renders all pages despite generic upload MIME and releases its reader on close', async () => {
  const { context, document, downloads, counts } = setup();
  await context.openVaultPreview(file('pdf'));
  assert.equal(counts().rendered, 2);
  assert.equal(document.getElementById('document-preview-body').children.length, 2);
  assert.equal(downloads.length, 0);
  context.closeVaultPreview();
  assert.equal(counts().destroyed, 1);
  assert.equal(document.getElementById('document-preview-body').children.length, 0);
});

test('closing during extraction prevents stale document content from appearing', async () => {
  const { context, document } = setup();
  let complete;
  context.loadOptionalAsset = () => new Promise(resolve => { complete = resolve; });
  const pending = context.openVaultPreview(file('docx'));
  context.closeVaultPreview();
  context.loadOptionalAsset = async () => {};
  complete();
  await pending;
  assert.equal(document.getElementById('document-preview-body').children.length, 0);
});

test('unreadable documents show a fallback and keep Download available', async () => {
  const { context, document, downloads } = setup();
  context.docx.renderAsync = async () => { throw new Error('Corrupt file'); };
  await context.openVaultPreview(file('docx'));
  assert.equal(document.getElementById('document-preview-status').textContent, 'Preview unavailable');
  document.getElementById('document-preview-download').onclick();
  assert.equal(downloads.length, 1);
});

test('Escape closes only the reader and returns focus to its launch button', async () => {
  const { context, document } = setup();
  const launch = document.createElement('button');
  launch.focus();
  await context.openVaultPreview(file('txt'));
  let prevented = false;
  let stopped = false;
  document.getElementById('modal-document-preview').onkeydown({
    key: 'Escape', preventDefault() { prevented = true; }, stopPropagation() { stopped = true; }
  });
  assert.ok(prevented && stopped);
  assert.equal(document.activeElement, launch);
  assert.equal(document.getElementById('document-preview-body').children.length, 0);
});
