import {useEffect, useState} from 'react';
import {q} from './data';
import {roomStore} from './store';

export type Spatial = {status: 'loading'} | {status: 'ready'} | {status: 'failed'; error: string};

// The spatial extension is about 6 MB gzipped, more than DuckDB itself, so
// only chapters that run spatial SQL load it, once, on first use. A
// production build reads it from the site's own copy, which `just map-build`
// downloads; dev fetches it from extensions.duckdb.org. DuckDB appends
// /v<version>/<platform>/spatial.duckdb_extension.wasm to the repository, and
// needs an absolute URL because it fetches from a worker.
let loading: Promise<void> | undefined;
let loaded = false;
function loadSpatial() {
  loading ??= (async () => {
    const {connector} = roomStore.getState().db;
    if (import.meta.env.PROD) {
      await connector.query(`SET GLOBAL custom_extension_repository = ${q(new URL('duckdb-ext', location.href).href)}`);
    }
    await connector.query('LOAD spatial');
    loaded = true;
  })();
  return loading;
}

/** Loads the spatial extension when a component first needs it. */
export function useSpatial(): Spatial {
  const [state, setState] = useState<Spatial>({status: loaded ? 'ready' : 'loading'});
  useEffect(() => {
    let live = true;
    loadSpatial().then(
      () => live && setState({status: 'ready'}),
      (e) => live && setState({status: 'failed', error: String(e)}),
    );
    return () => {
      live = false;
    };
  }, []);
  return state;
}
