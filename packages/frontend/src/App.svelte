<script lang="ts">
// app.css includes tailwind css dependencies that we use
import './app.css';
import '@fortawesome/fontawesome-free/css/all.min.css';
import { router } from 'tinro';
import Route from './lib/Route.svelte';
import Nav from './lib/Nav.svelte';
import { onDestroy, onMount } from 'svelte';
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
let showRunForm = $state(false);
let runPrefill = $state<{ image?: string; name?: string }>({});
let returnFocus: HTMLElement | undefined;
let unsubscribeRoute: (() => void) | undefined;

function openRunForm(prefill: { image?: string; name?: string } = {}): void {
  returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
  runPrefill = { ...prefill };
  showRunForm = true;
}

function closeRunForm(restoreFocus = true): void {
  showRunForm = false;
  runPrefill = {};
  if (restoreFocus && returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
  returnFocus = undefined;
}

function handleRoute(route: { path: string; from?: string; query: Record<string, string> }): void {
  if (route.path !== '/run') return;
  const parentRoute = route.from && route.from !== '/run' ? route.from : '/';
  openRunForm({ image: queryParam(route.query.image), name: queryParam(route.query.name) });
  router.goto(parentRoute);
}

onMount(() => {
  // Legacy /run links still open the shared dialog, but /run is never a standalone page.
  unsubscribeRoute = router.subscribe(handleRoute);
  router.goto(getRouterState().url);
  isMounted = true;
});

onDestroy(() => unsubscribeRoute?.());
</script>

<Route path="/*" breadcrumb="ToolHive" isAppMounted={isMounted}>
  <main class="flex h-screen w-screen flex-col overflow-hidden bg-[var(--pd-content-bg)]">
    <Nav />
    <div class="flex flex-col w-full flex-1 overflow-auto">
      <Route path="/" breadcrumb="MCP Servers">
        <Workloads onAddServer={openRunForm} />
      </Route>
      <Route path="/workloads/:name" breadcrumb="MCP Server" let:params>
        <WorkloadDetail name={params.name} />
      </Route>
      <Route path="/registry" breadcrumb="Registry">
        <Registry onAddServer={openRunForm} />
      </Route>
      <Route path="/run" breadcrumb="Run"></Route>
      <Route path="/settings" breadcrumb="Settings">
        <Settings />
      </Route>
    </div>
    {#if showRunForm}
      <RunForm
        image={runPrefill.image}
        name={runPrefill.name}
        onClose={() => closeRunForm()}
        onSubmitted={() => {
          closeRunForm(false);
          router.goto('/');
        }} />
    {/if}
  </main>
</Route>
