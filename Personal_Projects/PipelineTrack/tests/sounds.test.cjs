const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync(require('node:path').join(__dirname, '../javascript/ui/sounds.js'), 'utf8');
function setup(saved, unsupported = false) {
  let tones = 0, now = 1000;
  const listeners = {};
  const control = { addEventListener: (name, fn) => { listeners[name] = fn; } };
  const status = {};
  class Audio {
    state = 'running'; currentTime = 0; destination = {};
    createOscillator() { tones++; return {frequency:{},connect(){},start(){},stop(){},disconnect(){}}; }
    createGain() { return {gain:{setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){},disconnect(){}}; }
    suspend() { this.state = 'suspended'; return Promise.resolve(); }
    resume() { this.state = 'running'; return Promise.resolve(); }
  }
  const context = {window: {AudioContext: unsupported ? undefined : Audio}, document: {hidden:false,addEventListener(){}, getElementById:id => id === 'workspace-sounds' ? control : status}, localStorage:{getItem:()=>saved,setItem:(key,value)=>{saved=value;}}, performance:{now:()=>now}};
  vm.runInNewContext(source, context);
  return {context,control,tones:()=>tones,saved:()=>saved,advance:()=>{now+=1000;},change:value=>{control.value=value;listeners.change();}};
}
test('sound is opt-in, previews on enable, persists and mutes', async () => {
  const app = setup(null);
  await app.context.window.playFeedbackSound('success');
  assert.equal(app.tones(),0);
  app.change('on');
  assert.equal(app.tones(),2);
  assert.equal(app.saved(),'on');
  app.change('off'); app.advance();
  await app.context.window.playFeedbackSound('error');
  assert.equal(app.tones(),2);
});
test('suppresses rapid repeats, hidden-page audio and unknown cues', async () => {
  const app=setup('on');
  await app.context.window.playFeedbackSound('milestone');
  await app.context.window.playFeedbackSound('success');
  assert.equal(app.tones(),3);
  app.advance(); app.context.document.hidden=true;
  await app.context.window.playFeedbackSound('error');
  app.context.document.hidden=false;
  await app.context.window.playFeedbackSound('info');
  assert.equal(app.tones(),3);
  await app.context.window.playFeedbackSound('error');
  assert.equal(app.tones(),5);
});
test('missing audio support does not throw', async () => {
  await setup('on',true).context.window.playFeedbackSound('success');
});
