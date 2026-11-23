import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Stack, Text, useProductContext } from '@forge/react';
import { invoke } from '@forge/bridge';
import { displayLines } from './view-labels';
// Shows the saved snapshot immediately, then current labels looked up by permanent ID.
// If the lookup fails or an ID is no longer in the tree, the snapshot stays.
function FieldView() {
  const context = useProductContext();
  const value = context?.extension?.fieldValue;
  const [current, setCurrent] = useState(null);
  const keys = value?.paths?.map(p => p.ids.join('/')) || [];
  useEffect(() => {
    if (!keys.length) return;
    let live = true;
    invoke('currentLabels', { keys }).then(labels => { if (live) setCurrent(labels); }).catch(() => {});
    return () => { live = false; };
  }, [keys.join('|')]);
  const lines = displayLines(value, current);
  return <Stack space="space.050">
    {lines.length ? lines.map(line => <Text key={line.key}>{line.text}</Text>) : <Text>None</Text>}
  </Stack>;
}
ForgeReconciler.render(<FieldView />);
