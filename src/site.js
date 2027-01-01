// Roda dentro da página do site da Kuba (world MAIN), antes dos scripts dela, para que as curvas
// gravadas por lá também sejam reconhecidas pela extensão.
import { BUILTIN_CURVES } from './data/presets.js';
import { createTagger } from './tagger.js';

const tag = createTagger(BUILTIN_CURVES);
const send = HIDDevice.prototype.sendReport;
HIDDevice.prototype.sendReport = function (reportId, data) {
  return send.call(this, reportId, tag(reportId, data));
};
