import catalog from "./persona-catalog.json" with { type: "json" };

const known = new Set(catalog.map(([id]) => id));
const choice = (entry) => entry?.mbti ?? entry?.persona;

// Immutable preference operations allow devices to edit offline.
// Logical revision beats device clock skew; UUID is a deterministic concurrent tie-break.
export function createAppearanceStore({
  read,
  write,
  list,
  mkdir,
  uuid = () => crypto.randomUUID(),
}) {
  const dir = "/repo/preferences";
  async function entries() {
    await mkdir(dir);
    const values = [];
    for (const name of await list(dir)) {
      if (!/^appearance-[a-zA-Z0-9-]+\.json$/.test(name)) continue;
      const op = JSON.parse(await read(dir + "/" + name));
      if (
        !known.has(op?.persona) ||
        !known.has(choice(op)) ||
        !Number.isSafeInteger(op.revision) ||
        op.revision < 1 ||
        typeof op.id !== "string"
      ) {
        throw Error("云端形象配置格式错误");
      }
      values.push(op);
    }
    return values.sort(
      (a, b) => a.revision - b.revision || a.id.localeCompare(b.id),
    );
  }
  return {
    entries,
    importEntry: async (op) => {
      if (
        typeof op?.id !== "string" ||
        !/^[a-zA-Z0-9-]+$/.test(op.id) ||
        !known.has(op.persona) ||
        !known.has(choice(op)) ||
        !Number.isSafeInteger(op.revision) ||
        op.revision < 1
      )
        throw Error("云端形象配置格式错误");
      await mkdir(dir);
      await write(dir + "/appearance-" + op.id + ".json", JSON.stringify(op));
    },
    read: async () => choice((await entries()).at(-1)),
    save: async (persona) => {
      if (!known.has(persona)) throw Error("未知人物图标");
      const previous = (await entries()).at(-1);
      if (choice(previous) === persona) return;
      const id = uuid();
      const entry = { id, revision: (previous?.revision || 0) + 1, persona };
      // Clients through 1.1.4 reject any preference file with a P-type in
      // "persona". Keep their last usable icon there until they upgrade.
      if (persona.endsWith("P")) {
        entry.mbti = persona;
        entry.persona = previous?.persona.endsWith("J")
          ? previous.persona
          : "ISTJ";
      }
      await write(`${dir}/appearance-${id}.json`, JSON.stringify(entry));
    },
  };
}
