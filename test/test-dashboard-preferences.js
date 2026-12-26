'use strict';
const assert = require('assert');
const fs = require('fs'), path = require('path'), vm = require('vm');

const storage = new Map([['swt-sort', 'recent']]);
function loadDashboard() {
  const list = {};
  const page = vm.createContext({
    document: {
      getElementById: id => id === 'agent-list' ? list : { addEventListener() {} },
      querySelectorAll: () => []
    },
    localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) },
    CliState: require('../cli-state'), TerminalText: require('../terminal-text'), attentionAgents: new Set()
  });
  for (const file of ['connection.js', 'dashboard.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../public', file), 'utf8'), page, { filename: file });
  }
  page.show = agents => {
    page.agents = agents.slice();
    vm.runInContext('lastAgents = agents; renderAgents(lastAgents)', page);
  };
  // Read card order and stars from the rendered buttons.
  page.cards = () => Array.from(list.innerHTML.matchAll(/class="pin-btn([^"]*)"[^>]*togglePin\('agent-(\d+)'\)/g),
    ([, classes, id]) => (classes.includes('pinned') ? '*' : '') + id);
  return page;
}

const agent = (id, clientId, screen, name) => ({ id: 'agent-' + id, attrs: { clientId }, screen, name });
const recent = agent(1, 'a', 'main', 'worker');
const pinned = agent(2, 'b', 'main', 'worker');
const other = agent(3, 'a', 'other', 'alpha');
let page = loadDashboard();
page.show([other, recent, pinned]);
page.markRecent(recent.id);
page.togglePin(pinned.id);
assert.deepStrictEqual(page.cards(), ['*2', '1', '3'], 'same names and screen names on different machines stay distinct');

const reconnected = [other, { ...recent, id: 'agent-4' }, { ...pinned, id: 'agent-5', name: 'renamed' }];
page.show(reconnected);
assert.deepStrictEqual(page.cards(), ['*5', '4', '3'], 'both preferences follow the terminal after reconnect');

// A restarted server can assign old connection IDs to unrelated terminals.
storage.set('swt-pinned', '["agent-1"]');
storage.set('swt-recent', '{"agent-2":9999999999999}');
const afterRestart = [...reconnected, agent(1, 'c', 'main', 'beta'), agent(2, 'd', 'main', 'delta')];
page = loadDashboard();
page.show(afterRestart);
assert.deepStrictEqual(page.cards(), ['*5', '4', '3', '1', '2'], 'reload ignores legacy ID-based preferences');
page.togglePin('agent-5');
assert.deepStrictEqual(page.cards(), ['4', '3', '1', '2', '5'], 'unpin restores recent order immediately');
console.log('PASS dashboard pin and recent order across reconnect, rename, reload and ID reuse');
