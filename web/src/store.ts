import {
  BaseRoomStoreState,
  createBaseRoomSlice,
  createRoomStore,
} from '@sqlrooms/room-store';
import {
  createDuckDbSlice,
  createWasmDuckDbConnector,
  DuckDbSliceState,
} from '@sqlrooms/duckdb';
import {createMosaicSlice, MosaicSliceState} from '@sqlrooms/mosaic';
import ehWorker from '@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?url';
import mvpWorker from '@duckdb/duckdb-wasm/dist/duckdb-browser-mvp.worker.js?url';
import ehWasm from '@duckdb/duckdb-wasm/dist/duckdb-eh.wasm?url';
import mvpWasm from '@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm?url';

// ?db=chanelroad-2026-09-29 selects a published version; names are
// restricted so they can't escape the quoted URL below.
function dbUrl() {
  const name = new URLSearchParams(location.search).get('db') ?? 'chanelroad';
  if (!/^[\w.-]+$/.test(name)) throw new Error(`bad db name: ${name}`);
  return new URL(`db/${name}.duckdb`, location.href).href;
}

export type RoomState = BaseRoomStoreState &
  DuckDbSliceState &
  MosaicSliceState & {catalogReady: boolean};

export const {roomStore, useRoomStore} = createRoomStore<RoomState>(
  (set, get, store) => ({
    ...createBaseRoomSlice()(set, get, store),
    ...createDuckDbSlice({
      connector: createWasmDuckDbConnector({
        // DuckDB itself ships in the build instead of coming from jsDelivr.
        bundles: {mvp: {mainModule: mvpWasm, mainWorker: mvpWorker}, eh: {mainModule: ehWasm, mainWorker: ehWorker}},
        initializationQuery: `ATTACH '${dbUrl()}' AS src (READ_ONLY)`,
      }),
    })(set, get, store),
    ...createMosaicSlice()(set, get, store),
    catalogReady: false,
  }),
);

// A view in the in-memory database for every table in the attached catalog,
// so queries use bare names while Mosaic's cache tables land somewhere
// writable. (search_path would do this, but it is per-connection.) Charts read
// whole tables, so the subsets they plot are views too.
roomStore.subscribe(async (s, prev) => {
  if (!s.room.initialized || prev.room.initialized) return;
  const {connector} = s.db;
  const tables = await connector.query(`SELECT table_name FROM duckdb_tables() WHERE database_name = 'src'`);
  const views = tables.toArray().map((r) => `CREATE VIEW ${r.table_name} AS FROM src.${r.table_name}`);
  await connector.query([...views, `CREATE VIEW home AS FROM lot WHERE is_home`].join(';\n'));
  roomStore.setState({catalogReady: true});
});

// Dev only: lets a browser console (or an agent driving one) run SQL:
//   await roomStore.getState().db.connector.query('...')
if (import.meta.env.DEV) Object.assign(window, {roomStore});
