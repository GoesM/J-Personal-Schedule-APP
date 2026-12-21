import catalog from './persona-catalog.json' with { type: 'json' };

export const personas = catalog;

const families = [
  ['NT', '分析家', /^.NT/],
  ['NF', '外交家', /^.NF/],
  ['SJ', '守护者', /^.S.J$/],
  ['SP', '探险家', /^.S.P$/],
];

export function normalizePersona(value) {
  return personas.some(([id]) => id === value) ? value : 'ISTJ';
}

export function applyPersona(value) {
  const id = normalizePersona(value);
  const brand = document.querySelector('.brand-icon');
  const img = document.createElement('img');
  img.src = `personas/${id}/icon-256.png`;
  img.alt = `${id} 日程图标`;
  brand.replaceChildren(img);
}

function personaOption(id, name, selected) {
  const label = document.createElement('label');
  label.className = 'persona-option';
  const radio = document.createElement('input');
  radio.type = 'radio';
  radio.name = 'persona';
  radio.value = id;
  radio.checked = id === selected;

  const img = document.createElement('img');
  img.src = `personas/${id}/icon-256.png`;
  img.alt = '';
  img.width = 48;
  img.height = 48;
  const caption = document.createElement('span');
  caption.className = 'persona-caption';
  const code = document.createElement('strong');
  code.textContent = id;
  const title = document.createElement('span');
  title.textContent = name;
  caption.append(code, title);
  label.append(radio, img, caption);
  return label;
}

export function personaPicker(value) {
  const selected = normalizePersona(value);
  const picker = document.createElement('fieldset');
  picker.className = 'persona-picker';
  picker.setAttribute('aria-label', '选择 MBTI 形象');
  for (const [family, name, match] of families) {
    const section = document.createElement('section');
    section.className = 'persona-family';
    section.dataset.family = family;
    const heading = document.createElement('h3');
    heading.textContent = name;
    const options = document.createElement('div');
    options.className = 'persona-options';
    for (const [id, title] of personas) {
      if (match.test(id)) options.append(personaOption(id, title, selected));
    }
    section.append(heading, options);
    picker.append(section);
  }
  return picker;
}
