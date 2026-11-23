import React, { useEffect, useRef, useState } from 'react';
import ForgeReconciler, { Stack, Label, Select, Text, SectionMessage, Spinner } from '@forge/react';
import { CustomFieldEdit } from '@forge/react/jira';
import { view, invoke } from '@forge/bridge';
import { readPaths, writePaths, selectTier } from './model';
import { tierPicker } from './picker';
import { editMode } from './edit-mode';

function Editor() {
  const [paths, setPaths] = useState(null);
  const [configuration, setConfiguration] = useState(null);
  const [error, setError] = useState('');
  const [blocked, setBlocked] = useState(false);
  const [mode, setMode] = useState(editMode(undefined));
  // Always submit/extend the newest selection state, even if the host keeps an older callback.
  const latest = useRef(null);
  latest.current = paths;
  useEffect(() => {
    Promise.all([view.getContext(), invoke('loadHierarchy')]).then(([context, config]) => {
      setMode(editMode(context.extension?.renderContext));
      setConfiguration(config); setPaths(readPaths(context.extension.fieldValue, config.tree));
    })
      .catch(e => { setError(e.message); setBlocked(true); });
  }, []);
  if (blocked) return <SectionMessage appearance="error" title="Cannot edit this value"><Text>{error}</Text></SectionMessage>;
  if (!paths) return <Spinner />;
  async function submit() {
    try { setError(''); await view.submit(writePaths(latest.current, configuration.tree)); }
    catch (e) { setError(e.message || 'Could not save. Please try again.'); }
  }
  const value = writePaths(paths, configuration.tree);
  return <CustomFieldEdit onSubmit={submit} hideActionButtons={mode.hideActionButtons} disableSubmitOnBlur={mode.disableSubmitOnBlur} disableSubmitOnEnter>
    <Stack space="space.200">
      <Text>Select multiple options at each tier. Type in a list to search by name, parent name or ID.</Text>
      {configuration.tierLabels.map((name, index) => {
        const tier = index + 1;
        const picker = tierPicker(paths, tier, configuration.tree);
        const lower = name.toLowerCase();
        return <Stack key={name} space="space.100">
          <Label labelFor={`tier-${tier}`}>{`Tier ${tier}: ${name}`}</Label>
          <Select id={`tier-${tier}`} isMulti isSearchable isClearable closeMenuOnSelect={false} isDisabled={!picker.options.length}
            options={picker.grouped} value={picker.value}
            placeholder={!picker.options.length ? (tier === 1 ? `No ${lower} options available` : `Choose a parent above first`) : `Type to search ${picker.options.length} ${lower} options`}
            onChange={items => { try { const next = selectTier(latest.current, tier, (items || []).map(i => i.value.split('/')), configuration.tree); latest.current = next; setPaths(next); setError(''); if (mode.submitOnChange) view.submit(writePaths(next, configuration.tree)).catch(err => setError(err?.message || 'Could not update the value.')); } catch (e) { setError(e.message); } }} />
        </Stack>;
      })}
      <Text>Selected paths</Text>
      {value ? value.paths.map(p => <Text key={p.ids.join('/')}>{p.labels.join(' → ')}</Text>) : <Text>No selections</Text>}
      {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}
    </Stack>
  </CustomFieldEdit>;
}
ForgeReconciler.render(<Editor />);
