const fs = require('fs');
const path = 'C:/Users/Maurice/Documents/proj/admin-overview-preview.html';
let h = fs.readFileSync(path, 'utf8');

const map = {
  'Samuel Kariuki': 'Standard',
  'Mary Nyambura': 'Standard',
  'Joseph Ochieng': 'Standard',
  'Faith Wambui': 'Admin approved',
  'Dennis Mutua': 'Admin approved',
  'Beatrice Wairimu': 'Express merit',
  'Kevin Githinji': 'Review pending',
  'Ann Muthoni': 'Admin approved',
  'Brian Kibet': 'Express merit',
  'Mercy Chebet': 'Standard',
  "Stephen Ndung'u": 'Standard',
  'Catherine Achieng': 'Admin approved',
};

const start = h.indexOf('const PROVIDERS = [');
const end = h.indexOf('const PROVIDER_GROUPS');
let block = h.slice(start, end);

for (const [name, value] of Object.entries(map)) {
  const nameIdx = block.indexOf(`name: "${name}"`);
  if (nameIdx === -1) { console.log('missing', name); continue; }
  const nextName = block.indexOf('name:', nameIdx + 5);
  const objEnd = nextName === -1 ? block.length : nextName;
  const slice = block.slice(nameIdx, objEnd);
  const replaced = slice.replace(/express: "[^"]*"/, `express: "${value}"`);
  block = block.slice(0, nameIdx) + replaced + block.slice(objEnd);
}

h = h.slice(0, start) + block + h.slice(end);
fs.writeFileSync(path, h);
console.log('done');
