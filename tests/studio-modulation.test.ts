import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sanitizeRoutes,modulation} from '../src/studio-modulation.ts';
import {defaults,sanitizeProject} from '../src/sound-design-model.ts';
test('modulation routes validate, deduplicate and preserve base',()=>{const routes=sanitizeRoutes([{source:'lfo',target:'cutoff',depth:.5},{source:'lfo',target:'cutoff',depth:.8},{source:'bad',target:'wet',depth:1},{source:'left',target:'feedback',depth:9}]);assert.equal(routes.length,2);const v=modulation(defaults,routes,{lfo:1,left:1});assert.equal(v.cutoff,3200);assert.equal(v.feedback,.78);assert.equal(defaults.cutoff,800);assert.equal(modulation(defaults,routes,{}).cutoff,800);assert.deepEqual(sanitizeProject({modulation:routes}).modulation,routes);});
