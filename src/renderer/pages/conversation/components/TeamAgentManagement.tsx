/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { ipcBridge } from '@/common';
import type { TTeam, TeamAgent } from '@/common/types/teamTypes';
import { Button, Message, Modal, Select, Tooltip } from '@arco-design/web-react';
import { Add, Delete, Edit, User } from '@icon-park/react';
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import useSWR from 'swr';
import { useConversationAgents } from '@/renderer/pages/conversation/hooks/useConversationAgents';
import { AgentOptionLabel } from '@/renderer/pages/team/components/agentSelectUtils';
import { filterTeamSupportedAgents } from '@/renderer/pages/team/components/agentSelectUtils';
import type { AcpInitializeResult } from '@/common/types/acpTypes';
import { ConfigStorage } from '@/common/config/storage';

type TeamAgentManagementProps = {
  team: TTeam;
  onTeamUpdated?: () => void;
};

/**
 * Component for managing team agents within a team session.
 * Allows adding, removing, and renaming agents.
 */
const TeamAgentManagement: React.FC<TeamAgentManagementProps> = ({ team, onTeamUpdated }) => {
  const { t } = useTranslation();
  const [addAgentVisible, setAddAgentVisible] = useState(false);
  const [selectedAgentKey, setSelectedAgentKey] = useState<string>('');
  const [loading, setLoading] = useState(false);

  const { cliAgents, presetAssistants } = useConversationAgents();
  const [cachedInitResults, setCachedInitResults] = useState<Record<string, AcpInitializeResult> | null>(null);

  // Load cached init results for filtering
  React.useEffect(() => {
    ConfigStorage.get('acp.cachedInitializeResult')
      .then((data) => setCachedInitResults(data ?? null))
      .catch(() => setCachedInitResults(null));
  }, []);

  const supportedAgents = filterTeamSupportedAgents([...cliAgents, ...presetAssistants], cachedInitResults);

  const handleAddAgent = useCallback(async () => {
    if (!selectedAgentKey) {
      Message.warning(t('team.addAgentRequired', { defaultValue: 'Please select an agent' }));
      return;
    }

    setLoading(true);
    try {
      const agent = supportedAgents.find((a) => {
        const key = a.customAgentId ? `preset::${a.customAgentId}` : `cli::${a.backend}`;
        return key === selectedAgentKey;
      });

      if (!agent) {
        Message.error(t('team.agentNotFound', { defaultValue: 'Agent not found' }));
        return;
      }

      const newAgent: Omit<TeamAgent, 'slotId'> = {
        conversationId: '',
        role: 'teammate',
        status: 'pending',
        agentType: agent.presetAgentType || agent.backend,
        agentName: agent.name,
        conversationType: agent.backend === 'gemini' ? 'gemini' :
                         agent.backend === 'aionrs' ? 'aionrs' :
                         agent.backend === 'codex' ? 'acp' : 'acp',
        cliPath: agent.cliPath,
        customAgentId: agent.customAgentId,
      };

      await ipcBridge.team.addAgent.invoke({ teamId: team.id, agent: newAgent });
      onTeamUpdated?.();
      Message.success(t('team.addAgentSuccess', { defaultValue: 'Agent added successfully' }));
      setAddAgentVisible(false);
      setSelectedAgentKey('');
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      Message.error(msg || t('team.addAgentError', { defaultValue: 'Failed to add agent' }));
    } finally {
      setLoading(false);
    }
  }, [selectedAgentKey, supportedAgents, team.id, onTeamUpdated, t]);

  const handleRemoveAgent = useCallback(
    async (slotId: string, agentName: string) => {
      Modal.confirm({
        title: t('team.removeAgent.confirmTitle'),
        content: t('team.removeAgent.confirmContentWithName', {
          name: agentName,
          defaultValue: `Remove agent "${agentName}" from the team?`,
        }),
        okText: t('common.confirm'),
        cancelText: t('common.cancel'),
        okButtonProps: { status: 'danger' },
        onOk: async () => {
          try {
            await ipcBridge.team.removeAgent.invoke({ teamId: team.id, slotId });
            onTeamUpdated?.();
            Message.success(t('team.removeAgentSuccess', { defaultValue: 'Agent removed' }));
          } catch (error) {
            Message.error(t('team.removeAgentError', { defaultValue: 'Failed to remove agent' }));
          }
        },
      });
    },
    [team.id, onTeamUpdated, t]
  );

  const handleRenameAgent = useCallback(
    async (slotId: string, newName: string) => {
      try {
        await ipcBridge.team.renameAgent.invoke({ teamId: team.id, slotId, newName });
        onTeamUpdated?.();
        Message.success(t('team.renameAgentSuccess', { defaultValue: 'Agent renamed' }));
      } catch (error) {
        Message.error(t('team.renameAgentError', { defaultValue: 'Failed to rename agent' }));
      }
    },
    [team.id, onTeamUpdated, t]
  );

  const [renamingSlotId, setRenamingSlotId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const startRename = useCallback((agent: TeamAgent) => {
    setRenamingSlotId(agent.slotId);
    setRenameValue(agent.agentName);
  }, []);

  const finishRename = useCallback(() => {
    if (renamingSlotId && renameValue.trim()) {
      void handleRenameAgent(renamingSlotId, renameValue.trim());
    }
    setRenamingSlotId(null);
  }, [renamingSlotId, renameValue, handleRenameAgent]);

  return (
    <div className='flex flex-col gap-12px'>
      <div className='flex items-center justify-between'>
        <span className='text-14px font-medium text-t-primary'>
          {t('team.agents', { defaultValue: 'Agents' })}
        </span>
        <Button
          size='mini'
          type='primary'
          icon={<Add size='12' />}
          onClick={() => setAddAgentVisible(true)}
        >
          {t('team.addAgent', { defaultValue: 'Add Agent' })}
        </Button>
      </div>

      <div className='flex flex-col gap-8px'>
        {team.agents.map((agent) => (
          <div
            key={agent.slotId}
            className='flex items-center justify-between p-8px bg-[var(--color-fill-2)] rd-6px'
          >
            <div className='flex items-center gap-8px'>
              <User size='14' fill='var(--color-text-2)' />
              {renamingSlotId === agent.slotId ? (
                <input
                  className='text-13px bg-transparent border border-[var(--border-1)] rd-4px px-4px'
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  onBlur={finishRename}
                  onKeyDown={(e) => e.key === 'Enter' && finishRename()}
                  autoFocus
                />
              ) : (
                <span className='text-13px text-t-primary'>
                  {agent.agentName}
                  {agent.role === 'leader' && (
                    <span className='ml-4px text-11px text-[var(--color-primary-6)]'>
                      {t('team.leader', { defaultValue: 'Leader' })}
                    </span>
                  )}
                </span>
              )}
            </div>

            {agent.role !== 'leader' && renamingSlotId !== agent.slotId && (
              <div className='flex items-center gap-4px'>
                <Tooltip content={t('team.renameAgent', { defaultValue: 'Rename' })}>
                  <Button
                    size='mini'
                    type='text'
                    icon={<Edit size='12' />}
                    onClick={() => startRename(agent)}
                  />
                </Tooltip>
                <Tooltip content={t('team.removeAgent', { defaultValue: 'Remove' })}>
                  <Button
                    size='mini'
                    type='text'
                    status='danger'
                    icon={<Delete size='12' />}
                    onClick={() => void handleRemoveAgent(agent.slotId, agent.agentName)}
                  />
                </Tooltip>
              </div>
            )}
          </div>
        ))}
      </div>

      <Modal
        title={t('team.addAgent', { defaultValue: 'Add Agent' })}
        visible={addAgentVisible}
        onOk={handleAddAgent}
        onCancel={() => {
          setAddAgentVisible(false);
          setSelectedAgentKey('');
        }}
        confirmLoading={loading}
        okButtonProps={{ disabled: !selectedAgentKey }}
      >
        <Select
          placeholder={t('team.selectAgent', { defaultValue: 'Select an agent' })}
          value={selectedAgentKey}
          onChange={setSelectedAgentKey}
          style={{ width: '100%' }}
          showSearch
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          filterOption={(input: string, option: any) => {
            const label = option?.props?.children?.props?.agent?.name as string | undefined;
            return (label ?? '').toLowerCase().includes(input.toLowerCase());
          }}
        >
          {supportedAgents.map((agent) => {
            const key = agent.customAgentId ? `preset::${agent.customAgentId}` : `cli::${agent.backend}`;
            return (
              <Select.Option key={key} value={key}>
                <AgentOptionLabel agent={agent} />
              </Select.Option>
            );
          })}
        </Select>
      </Modal>
    </div>
  );
};

export default TeamAgentManagement;