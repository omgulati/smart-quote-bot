import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
export class Store {
  constructor(dir) {
    this.dir = dir;
    this.queues = new Map();
  }
  path(name) {
    if (!/^[a-z_]+$/.test(name)) throw Error("Invalid collection");
    return path.join(this.dir, name + ".json");
  }
  async read(name, seed = []) {
    await fs.mkdir(this.dir, { recursive: true });
    try {
      return JSON.parse(await fs.readFile(this.path(name), "utf8"));
    } catch (e) {
      if (e.code !== "ENOENT" && !(e instanceof SyntaxError)) throw e;
      if (e instanceof SyntaxError)
        await fs.rename(
          this.path(name),
          this.path(name) + ".corrupt-" + Date.now(),
        );
      await this.write(name, seed);
      return structuredClone(seed);
    }
  }
  async write(name, value) {
    const tmp = this.path(name) + "." + randomUUID() + ".tmp";
    await fs.mkdir(this.dir, { recursive: true });
    await fs.writeFile(tmp, JSON.stringify(value, null, 2), { mode: 0o600 });
    await fs.rename(tmp, this.path(name));
  }
  async update(name, fn, seed = []) {
    const next = (this.queues.get(name) || Promise.resolve())
      .catch(() => {})
      .then(async () => {
        const v = await this.read(name, seed);
        const result = await fn(v);
        await this.write(name, result);
        return result;
      });
    this.queues.set(name, next);
    return next;
  }
  async backup(products) {
    const dir = path.join(this.dir, "backups");
    await fs.mkdir(dir, { recursive: true });
    let stamp = Date.now();
    while (true) {
      try {
        await fs.writeFile(
          path.join(dir, `products-${stamp}.json`),
          JSON.stringify(products),
          { flag: "wx", mode: 0o600 },
        );
        break;
      } catch (e) {
        if (e.code !== "EEXIST") throw e;
        stamp++;
      }
    }
    const files = (await fs.readdir(dir))
      .filter((n) => /^products-\d+\.json$/.test(n))
      .sort();
    for (const f of files.slice(0, -10)) await fs.unlink(path.join(dir, f));
  }
  async backups() {
    try {
      return (await fs.readdir(path.join(this.dir, "backups")))
        .filter((n) => /^products-\d+\.json$/.test(n))
        .sort()
        .reverse();
    } catch {
      return [];
    }
  }
  async restoreData(name) {
    if (!/^products-\d+\.json$/.test(name)) throw Error("Invalid backup name");
    return JSON.parse(
      await fs.readFile(path.join(this.dir, "backups", name), "utf8"),
    );
  }
}
