/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { ipcBridge } from '@/common';
import type { TChatConversation } from '@/common/config/storage';
import type { TeamAgent } from '@/common/types/teamTypes';
import { Button, Dropdown, Menu, Message, Modal, Tooltip } from '@arco-design/web-react';
import { Add, Peoples, Right } from '@icon-park/react';
import React, { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useTeamList } from '@/renderer/pages/team/hooks/useTeamList';
import TeamCreateModal from '@/renderer/pages/team/components/TeamCreateModal';
import useSWR from 'swr';
import { iconColors } from '@/renderer/styles/colors';

type TeamPanelProps = {
  conversation: TChatConversation;
  onTeamCreated?: (teamId: string) => void;
};

/**
 * TeamPanel component that can be integrated into conversation pages.
 * Allows users to create teams and assign tasks to agents.
 */
const TeamPanel: React.FC<TeamPanelProps> = ({ conversation, onTeamCreated }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { teams, mutate: refreshTeams } = useTeamList();
  const [createTeamVisible, setCreateTeamVisible] = useState(false);
  const [loading, setLoading] = useState(false);

  // Get team agents if this conversation is already part of a team
  const teamId = (conversation.extra as { teamId?: string })?.teamId;
  const { data: team } = useSWR(
    teamId ? `team/${teamId}` : null,
    () => ipcBridge.team.get.invoke({ id: teamId! })
  );

  // Determine if the conversation can be converted to a team
  // Must have workspace and be an ACP-compatible agent
  const canConvertToTeam = useMemo(() => {
    const hasWorkspace = Boolean(conversation.extra?.workspace);
    const isTeamCompatible = ['acp', 'codex', 'aionrs', 'gemini'].includes(conversation.type);
    return hasWorkspace && isTeamCompatible;
  }, [conversation]);

  // Resolve backend from conversation type and extra
  const backend = useMemo(() => {
    if (conversation.type === 'gemini') return 'gemini';
    if (conversation.type === 'aionrs') return 'aionrs';
    if (conversation.type === 'codex') return 'codex';
    return (conversation.extra as { backend?: string })?.backend || 'claude';
  }, [conversation]);

  const handleCreateTeam = useCallback(
    async (team: import('@/common/types/teamTypes').TTeam) => {
      await refreshTeams();
      onTeamCreated?.(team.id);
      // Navigate to team page
      void navigate(`/team/${team.id}`);
    },
    [navigate, onTeamCreated, refreshTeams]
  );

  const handleAddToExistingTeam = useCallback(
    async (teamId: string) => {
      setLoading(true);
      try {
        const agent: Omit<TeamAgent, 'slotId'> = {
          conversationId: conversation.id,
          role: 'teammate',
          agentType: backend,
          agentName: conversation.name || 'Teammate',
          conversationType: conversation.type,
          status: 'idle',
        };

        await ipcBridge.team.addAgent.invoke({ teamId, agent });
        await ipcBridge.conversation.update.invoke({
          id: conversation.id,
          updates: { extra: { ...(conversation.extra as Record<string, unknown>), teamId } as unknown as typeof conversation.extra },
        });
        Message.success(t('team.addToTeamSuccess', { defaultValue: 'Added to team successfully' }));
        void navigate(`/team/${teamId}`);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        Message.error(msg || t('team.addToTeamError', { defaultValue: 'Failed to add to team' }));
      } finally {
        setLoading(false);
      }
    },
    [conversation, navigate, t, backend]
  );

  const handleConvertToOneClickTeam = useCallback(async () => {
    setLoading(true);
    try {
      const leaderConversationId = conversation.id;

      // Create a new team with current conversation as leader
      const team = await ipcBridge.team.create.invoke({
        userId: 'system_default_user',
        name: `${conversation.name || 'Team'} - Team`,
        workspace: conversation.extra?.workspace || '',
        workspaceMode: 'shared',
        agents: [
          {
            slotId: '',
            conversationId: leaderConversationId,
            role: 'leader',
            status: 'idle',
            agentType: backend,
            agentName: 'Leader',
            conversationType: conversation.type,
          },
        ],
      });

      // Update conversation extra to link it to the team
      await ipcBridge.conversation.update.invoke({
        id: conversation.id,
        updates: { extra: { ...(conversation.extra as Record<string, unknown>), teamId: team.id } as unknown as typeof conversation.extra },
      });

      await refreshTeams();
      Message.success(t('team.createSuccess', { defaultValue: 'Team created successfully' }));
      void navigate(`/team/${team.id}`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      Message.error(msg || t('team.createError', { defaultValue: 'Failed to create team' }));
    } finally {
      setLoading(false);
    }
  }, [conversation, navigate, refreshTeams, t, backend]);

  // If already part of a team, show team info
  if (team && teamId) {
    return (
      <div className='flex items-center gap-8px px-12px py-8px bg-[var(--color-fill-1)] rd-8px'>
        <Peoples theme='outline' size='16' fill={iconColors.primary} />
        <span className='text-14px font-medium text-t-primary'>{team.name}</span>
        <Button
          size='mini'
          type='text'
          onClick={() => void navigate(`/team/${team.id}`)}
        >
          {t('team.viewTeam', { defaultValue: 'View Team' })}
        </Button>
      </div>
    );
  }

  // Show team options dropdown
  const menu = (
    <Menu>
      <Menu.Item
        key='create'
        onClick={() => setCreateTeamVisible(true)}
      >
        {t('team.createNewTeam', { defaultValue: 'Create New Team' })}
      </Menu.Item>
      {teams.length > 0 && (
        <Menu.SubMenu
          key='add-to-team'
          title={t('team.addToExistingTeam', { defaultValue: 'Add to Existing Team' })}
        >
          {teams
            .filter((t) => t.agents.length < 5) // Limit to teams with capacity
            .map((t) => (
              <Menu.Item
                key={t.id}
                onClick={() => void handleAddToExistingTeam(t.id)}
              >
                {t.name} ({t.agents.length} agents)
              </Menu.Item>
            ))}
        </Menu.SubMenu>
      )}
      {canConvertToTeam && (
        <Menu.Item
          key='convert'
          onClick={() => void handleConvertToOneClickTeam()}
        >
          {t('team.convertToTeam', { defaultValue: 'Convert to Team' })}
        </Menu.Item>
      )}
    </Menu>
  );

  return (
    <>
      <Dropdown droplist={menu} trigger={['click']}>
        <Tooltip content={t('team.teamPanel', { defaultValue: 'Team Management' })}>
          <Button
            size='mini'
            type='text'
            icon={
              <div className='flex items-center gap-4px'>
                <Peoples theme='outline' size='14' fill={iconColors.primary} />
                <span className='text-12px'>{t('team.team', { defaultValue: 'Team' })}</span>
              </div>
            }
            loading={loading}
          />
        </Tooltip>
      </Dropdown>

      <TeamCreateModal
        visible={createTeamVisible}
        onClose={() => setCreateTeamVisible(false)}
        onCreated={handleCreateTeam}
      />
    </>
  );
};

export default TeamPanel;