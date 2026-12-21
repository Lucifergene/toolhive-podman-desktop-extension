<script lang="ts">
// app.css includes tailwind css dependencies that we use
import './app.css';
import '@fortawesome/fontawesome-free/css/all.min.css';
import { router } from 'tinro';
import Route from './lib/Route.svelte';
import Nav from './lib/Nav.svelte';
import { onMount } from 'svelte';
import { getRouterState } from './api/client';
import Workloads from './routes/Workloads.svelte';
import Registry from './routes/Registry.svelte';
import Settings from './routes/Settings.svelte';
import RunForm from './lib/RunForm.svelte';
import WorkloadDetail from './routes/WorkloadDetail.svelte';
import { queryParam } from './lib/queryParam';

// Using our router instance, we can determine if the application has been mounted.
router.mode.hash();
let isMounted = $state(false);

onMount(() => {
  // Load router state on application startup
  const state = getRouterState();
  router.goto(state.url);
  isMounted = true;
});
</script>

<Route path="/*" breadcrumb="ToolHive" isAppMounted={isMounted}>
  <main class="flex flex-col w-screen h-screen overflow-hidden bg-[var(--pd-content-bg)]">
    <Nav />
    <div class="flex flex-col w-full flex-1 overflow-auto">
      <Route path="/" breadcrumb="Workloads">
        <Workloads />
      </Route>
      <Route path="/workloads/:name" breadcrumb="Workload" let:params>
        <WorkloadDetail name={params.name} />
      </Route>
      <Route path="/registry" breadcrumb="Registry">
        <Registry />
      </Route>
      <Route path="/run" breadcrumb="Run" let:meta>
        <RunForm image={queryParam(meta.query.image)} name={queryParam(meta.query.name)} />
      </Route>
      <Route path="/settings" breadcrumb="Settings">
        <Settings />
      </Route>
    </div>
  </main>
</Route>
