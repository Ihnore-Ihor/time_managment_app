/** Сторінка для перевірки в справжньому браузері: лише виставляє модулі назовні. */
import { Account, HttpTransport, IndexedDbStorage, SyncEngine, exportBackup, importBackup, newId } from "../../../packages/sync/src/index.ts";
import { WorldStore } from "../../../packages/sync/src/world.ts";
import { newCard } from "../../../packages/rules/src/index.ts";

async function boot() {
  const world = await WorldStore.open({ storage: new IndexedDbStorage("app"), channel: "app" });
  const http = new HttpTransport();
  const engine = new SyncEngine(world.store, http, { lock: "app-sync", afterChangeMs: 100, everyMs: 1000 });
  const account = new Account(world.store, http, engine);
  const phases: string[] = [];
  engine.subscribe((status) => phases.push(status.phase));
  engine.start();
  const add = (title: string) =>
    world.apply([newCard(world.world(), { at: world.store.now(), zone: "Europe/Kyiv" }, newId(), title)]);
  const titles = () => Object.values(world.world().cards).map((card) => card.title).sort();
  Object.assign(window, { app: { world, engine, account, phases, add, titles, exportBackup, importBackup } });
  document.body.dataset["ready"] = "1";
}
void boot();
