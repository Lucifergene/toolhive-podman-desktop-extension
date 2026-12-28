"""Fetch immutable upstream design evidence at the requested release tag."""
import json, urllib.request
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor

ROOT = Path(__file__).parent / 'sources'
paths = ['tailwind.config.cjs', 'tailwind-color-palette.json',
    'packages/main/src/plugin/color-registry.ts',
    'packages/renderer/src/app.css']
paths += ['packages/ui/src/lib/'+p+'.svelte' for p in [
    'layouts/NavPage','layouts/Page','layouts/DetailsPage','inputs/Input',
    'inputs/SearchInput','button/Button','modal/Modal','table/Table',
    'screen/EmptyScreen','screen/FilteredEmptyScreen','statusIcon/StatusIcon','tab/Tab']]
paths += ['packages/renderer/src/lib/'+p+'.svelte' for p in [
    'container/ContainerList','container/ContainerDetails','container/ContainerDetailsSummary',
    'container/ContainerColumnNameContainer','container/ContainerColumnStatus','container/ContainerEmptyScreen',
    'image/ImagesList','image/ImageColumnName','image/ImageEmptyScreen','pod/PodsList','pod/PodEmptyScreen',
    'volume/VolumesList','volume/VolumeEmptyScreen','ui/EnvironmentDropdown','ui/DetailsPage',
    'details/DetailsTable','details/DetailsTitle','details/DetailsCell','dialogs/Dialog','style/ColorsStyle']]
def get(path):
    target=ROOT/path
    target.parent.mkdir(parents=True,exist_ok=True)
    target.write_bytes(urllib.request.urlopen('https://raw.githubusercontent.com/containers/podman-desktop/v1.31.0/'+path).read())
    return path
if __name__=='__main__':
    with ThreadPoolExecutor(max_workers=8) as pool:
        print('\n'.join(pool.map(get,paths)))
