const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { load } = require('./helpers/load.cjs');

// Minimal synchronous hook runtime: one component instance, effects run after each render.
// The drafts module is loaded once so every mounted "dialog" shares the same in-memory store.
let active;
const react = {
  useState: (...args) => active.useState(...args),
  useRef: (...args) => active.useRef(...args),
  useMemo: (...args) => active.useMemo(...args),
  useEffect: (...args) => active.useEffect(...args),
};
const drafts = load(path.resolve(__dirname, '../src/dialogDrafts.ts'), { react });

function mount(component) {
  const slots = [];
  let index = 0;
  let effects = [];
  const runtime = {
    useState(initial) {
      const slot = index++;
      if (!(slot in slots)) slots[slot] = typeof initial === 'function' ? initial() : initial;
      return [
        slots[slot],
        (next) => {
          slots[slot] = typeof next === 'function' ? next(slots[slot]) : next;
        },
      ];
    },
    useRef(value) {
      const slot = index++;
      if (!(slot in slots)) slots[slot] = { current: value };
      return slots[slot];
    },
    useMemo(factory) {
      index++;
      return factory();
    },
    useEffect(effect) {
      index++;
      effects.push(effect);
    },
  };
  const render = (props) => {
    active = runtime;
    index = 0;
    effects = [];
    const result = component(drafts, props);
    effects.forEach((effect) => effect());
    return result;
  };
  return { drafts, render };
}

function form(drafts, { key, initial, value }) {
  const draft = drafts.useDialogDraft(key);
  const current = value ?? draft.saved ?? initial;
  drafts.useDialogDraftSync(draft, current, current !== initial);
  return { draft, current };
}

test('dialog drafts survive closing and reopening until discarded', () => {
  const first = mount(form);
  first.drafts.setDialogDraftOwner(1);
  first.drafts.clearDialogDrafts();
  const key = first.drafts.dialogDraftKey('case', 7, null);
  assert.equal(key, 'case:7:-');
  const typed = first.render({ key, initial: '', value: '未提交的步骤' });
  assert.equal(typed.draft.restored, false);

  const reopened = mount(form).render({ key, initial: '' });
  assert.equal(reopened.current, '未提交的步骤');
  assert.equal(reopened.draft.restored, true);
  reopened.draft.discard();
  assert.equal(mount(form).render({ key, initial: '' }).draft.saved, undefined);
});

test('unchanged forms, successful submits and null keys leave no draft', () => {
  const { drafts, render } = mount(form);
  drafts.setDialogDraftOwner(1);
  const key = 'project-new';
  render({ key, initial: '', value: '草稿' });
  render({ key, initial: '', value: '' });
  assert.equal(mount(form).render({ key, initial: '' }).draft.saved, undefined);

  const saving = mount(form);
  const { draft } = saving.render({ key, initial: '', value: '已提交' });
  draft.clear();
  saving.render({ key, initial: '', value: '已提交' });
  assert.equal(mount(form).render({ key, initial: '' }).draft.saved, undefined);

  mount(form).render({ key: null, initial: '', value: '不缓存' });
  assert.equal(mount(form).render({ key: null, initial: '' }).draft.saved, undefined);
});

test('switching or leaving the account drops every draft', () => {
  const { drafts, render } = mount(form);
  drafts.setDialogDraftOwner(1);
  render({ key: 'risk:1:R1:3', initial: '', value: '处理说明' });
  drafts.setDialogDraftOwner(1);
  assert.equal(mount(form).render({ key: 'risk:1:R1:3', initial: '' }).current, '处理说明');
  drafts.setDialogDraftOwner(2);
  assert.equal(mount(form).render({ key: 'risk:1:R1:3', initial: '' }).draft.saved, undefined);
  drafts.setDialogDraftOwner(2);
  render({ key: 'risk:1:R1:3', initial: '', value: '另一个账号' });
  drafts.setDialogDraftOwner(null);
  assert.equal(mount(form).render({ key: 'risk:1:R1:3', initial: '' }).draft.saved, undefined);
});

test('handling drafts restore status and note, and reset to the saved handling', () => {
  const handling = (drafts, props) => drafts.useHandlingDraft(props.key, 'PENDING', '');
  const typing = mount(handling);
  typing.drafts.setDialogDraftOwner(5);
  const first = typing.render({ key: 'code:2:F1:4' });
  first.setState('CONFIRMED');
  first.setNote('已复现');
  typing.render({ key: 'code:2:F1:4' });

  const reopened = mount(handling);
  const restored = reopened.render({ key: 'code:2:F1:4' });
  assert.deepEqual([restored.state, restored.note], ['CONFIRMED', '已复现']);
  assert.equal(restored.draft.restored, true);
  restored.reset();
  const reset = reopened.render({ key: 'code:2:F1:4' });
  assert.deepEqual([reset.state, reset.note], ['PENDING', '']);
  // A newer record revision never reuses the older draft.
  assert.equal(mount(handling).render({ key: 'code:2:F1:5' }).draft.restored, false);
});

test('wizards seed typed fields before their hooks and stop storing after a successful submit', () => {
  drafts.setDialogDraftOwner(9);
  const key = drafts.dialogDraftKey('new-code-analysis', 3);
  const wizard = (api, { value }) => {
    const seeded = api.readDialogDraft(key)?.title ?? '';
    const draft = api.useDialogDraft(key);
    const title = value ?? seeded;
    api.useDialogDraftSync(draft, { title }, title !== '');
    return { draft, title };
  };
  mount(wizard).render({ value: '订单接口检查' });
  const reopened = mount(wizard);
  const restored = reopened.render({});
  assert.equal(restored.title, '订单接口检查');
  restored.draft.clear();
  reopened.render({ value: '订单接口检查' });
  assert.equal(drafts.readDialogDraft(key), undefined);
  // The next opening starts fresh and can keep a new draft again.
  mount(wizard).render({ value: '新一次输入' });
  assert.deepEqual(drafts.readDialogDraft(key), { title: '新一次输入' });
});
