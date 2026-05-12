/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { ipcBridge } from '@/common';
import type { TTeam, TeamAgent, TeamTask } from '@/common/types/teamTypes';
import { Button, Card, Input, List, Message, Modal, Select, Tag, Timeline } from '@arco-design/web-react';
import { Add, Check, Close, Delete, Edit, Play, Send } from '@icon-park/react';
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import useSWR from 'swr';

type TaskAssignmentPanelProps = {
  team: TTeam;
  currentAgentSlotId?: string;
  onTaskSent?: () => void;
};

/** Map task status to color tag */
function getStatusColor(status: string): string {
  switch (status) {
    case 'pending':
      return 'orange';
    case 'in-progress':
      return 'blue';
    case 'completed':
      return 'green';
    case 'failed':
      return 'red';
    default:
      return 'default';
  }
}

type QuickTask = {
  id: string;
  title: string;
  description: string;
  assignedTo?: string;
  status: 'pending' | 'in-progress' | 'completed' | 'failed';
};

/**
 * TaskAssignmentPanel allows the leader agent to create and distribute tasks to teammates.
 */
const TaskAssignmentPanel: React.FC<TaskAssignmentPanelProps> = ({
  team,
  currentAgentSlotId,
  onTaskSent,
}) => {
  const { t } = useTranslation();
  const [newTaskVisible, setNewTaskVisible] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDescription, setTaskDescription] = useState('');
  const [assignedAgent, setAssignedAgent] = useState<string>('');
  const [loading, setLoading] = useState(false);

  const { data: tasks, mutate: refreshTasks } = useSWR<TeamTask[]>(
    `team-tasks/${team.id}`,
    () => ipcBridge.team.listTasks.invoke({ teamId: team.id }),
    { revalidateOnFocus: false }
  );

  const isLeader = team.agents.find((a) => a.slotId === currentAgentSlotId)?.role === 'leader';
  const teammateAgents = team.agents.filter((a) => a.role === 'teammate');

  const handleCreateTask = useCallback(async () => {
    if (!taskTitle.trim()) {
      Message.warning(t('team.taskTitleRequired', { defaultValue: 'Task title is required' }));
      return;
    }

    setLoading(true);
    try {
      const now = Date.now();
      const task: Omit<TeamTask, 'id'> = {
        teamId: team.id,
        subject: taskTitle.trim(),
        title: taskTitle.trim(),
        description: taskDescription.trim(),
        status: 'pending',
        owner: assignedAgent || undefined,
        assignedTo: assignedAgent || undefined,
        createdBy: currentAgentSlotId,
        createdAt: now,
        updatedAt: now,
      };

      await ipcBridge.team.createTask.invoke({ task });
      onTaskSent?.();
      await refreshTasks();
      Message.success(t('team.taskCreated', { defaultValue: 'Task created successfully' }));
      setNewTaskVisible(false);
      setTaskTitle('');
      setTaskDescription('');
      setAssignedAgent('');
    } catch (error) {
      Message.error(t('team.taskCreateError', { defaultValue: 'Failed to create task' }));
    } finally {
      setLoading(false);
    }
  }, [taskTitle, taskDescription, assignedAgent, team.id, currentAgentSlotId, refreshTasks, onTaskSent, t]);

  const handleAssignTask = useCallback(
    async (taskId: string, slotId: string) => {
      try {
        await ipcBridge.team.assignTask.invoke({ teamId: team.id, taskId, slotId });
        await refreshTasks();
        Message.success(t('team.taskAssigned', { defaultValue: 'Task assigned' }));
      } catch (error) {
        Message.error(t('team.taskAssignError', { defaultValue: 'Failed to assign task' }));
      }
    },
    [team.id, refreshTasks, t]
  );

  const handleUpdateTaskStatus = useCallback(
    async (taskId: string, status: TeamTask['status']) => {
      try {
        await ipcBridge.team.updateTask.invoke({ teamId: team.id, taskId, updates: { status } });
        await refreshTasks();
      } catch (error) {
        Message.error(t('team.taskUpdateError', { defaultValue: 'Failed to update task' }));
      }
    },
    [team.id, refreshTasks, t]
  );

  const handleDeleteTask = useCallback(
    async (taskId: string) => {
      try {
        await ipcBridge.team.deleteTask.invoke({ teamId: team.id, taskId });
        await refreshTasks();
        Message.success(t('team.taskDeleted', { defaultValue: 'Task deleted' }));
      } catch (error) {
        Message.error(t('team.taskDeleteError', { defaultValue: 'Failed to delete task' }));
      }
    },
    [team.id, refreshTasks, t]
  );

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'pending':
        return 'orange';
      case 'in-progress':
        return 'blue';
      case 'completed':
        return 'green';
      case 'failed':
        return 'red';
      default:
        return 'default';
    }
  };

  return (
    <div className='flex flex-col gap-12px'>
      <div className='flex items-center justify-between'>
        <span className='text-14px font-medium text-t-primary'>
          {t('team.tasks', { defaultValue: 'Tasks' })}
        </span>
        {isLeader && (
          <Button
            size='mini'
            type='primary'
            icon={<Add size='12' />}
            onClick={() => setNewTaskVisible(true)}
          >
            {t('team.addTask', { defaultValue: 'Add Task' })}
          </Button>
        )}
      </div>

      {tasks && tasks.length > 0 ? (
        <List
          dataSource={tasks}
          render={(task) => {
            const assignedAgent = team.agents.find((a) => a.slotId === (task.assignedTo || task.owner));
            const isMyTask = (task.assignedTo || task.owner) === currentAgentSlotId;

            return (
              <List.Item
                key={task.id}
                className='border-b border-[var(--border-1)] pb-8px mb-8px last:border-0 last:pb-0 last:mb-0'
              >
                <div className='flex flex-col gap-8px'>
                  <div className='flex items-start justify-between'>
                    <div className='flex-1'>
                      <div className='flex items-center gap-8px mb-4px'>
                        <span className='text-13px font-medium text-t-primary'>
                          {task.title}
                        </span>
                        <Tag color={getStatusColor(task.status)} size='small'>
                          {t(`team.taskStatus.${task.status}`, { defaultValue: task.status })}
                        </Tag>
                      </div>
                      {task.description && (
                        <div className='text-12px text-t-secondary line-clamp-2'>
                          {task.description}
                        </div>
                      )}
                    </div>
                    {isLeader && (
                      <Button
                        size='mini'
                        type='text'
                        status='danger'
                        icon={<Delete size='12' />}
                        onClick={() => void handleDeleteTask(task.id)}
                      />
                    )}
                  </div>

                  <div className='flex items-center justify-between'>
                    {assignedAgent ? (
                      <span className='text-12px text-t-secondary'>
                        {t('team.assignedTo', { defaultValue: 'Assigned to' })}: {assignedAgent.agentName}
                      </span>
                    ) : (
                      <span className='text-12px text-t-secondary'>
                        {t('team.unassigned', { defaultValue: 'Unassigned' })}
                      </span>
                    )}

                    {isMyTask && task.status === 'pending' && (
                      <div className='flex gap-4px'>
                        <Button
                          size='mini'
                          type='text'
                          onClick={() => void handleUpdateTaskStatus(task.id, 'in-progress')}
                        >
                          {t('team.startTask', { defaultValue: 'Start' })}
                        </Button>
                      </div>
                    )}

                    {isMyTask && task.status === 'in-progress' && (
                      <div className='flex gap-4px'>
                        <Button
                          size='mini'
                          type='text'
                          status='success'
                          onClick={() => void handleUpdateTaskStatus(task.id, 'completed')}
                        >
                          {t('team.completeTask', { defaultValue: 'Complete' })}
                        </Button>
                        <Button
                          size='mini'
                          type='text'
                          status='danger'
                          onClick={() => void handleUpdateTaskStatus(task.id, 'failed')}
                        >
                          {t('team.failTask', { defaultValue: 'Fail' })}
                        </Button>
                      </div>
                    )}
                  </div>

                  {isLeader && !(task.assignedTo || task.owner) && teammateAgents.length > 0 && (
                    <Select
                      placeholder={t('team.assignTo', { defaultValue: 'Assign to...' })}
                      style={{ width: '100%' }}
                      onChange={(slotId) => void handleAssignTask(task.id, slotId)}
                      size='mini'
                    >
                      {teammateAgents.map((agent) => (
                        <Select.Option key={agent.slotId} value={agent.slotId}>
                          {agent.agentName}
                        </Select.Option>
                      ))}
                    </Select>
                  )}
                </div>
              </List.Item>
            );
          }}
        />
      ) : (
        <div className='text-center py-20px text-t-secondary text-13px'>
          {t('team.noTasks', { defaultValue: 'No tasks yet' })}
        </div>
      )}

      <Modal
        title={t('team.createTask', { defaultValue: 'Create Task' })}
        visible={newTaskVisible}
        onOk={handleCreateTask}
        onCancel={() => {
          setNewTaskVisible(false);
          setTaskTitle('');
          setTaskDescription('');
          setAssignedAgent('');
        }}
        confirmLoading={loading}
        okButtonProps={{ disabled: !taskTitle.trim() }}
      >
        <div className='flex flex-col gap-12px'>
          <Input
            placeholder={t('team.taskTitle', { defaultValue: 'Task title' })}
            value={taskTitle}
            onChange={setTaskTitle}
            maxLength={100}
          />
          <Input.TextArea
            placeholder={t('team.taskDescription', { defaultValue: 'Task description (optional)' })}
            value={taskDescription}
            onChange={setTaskDescription}
            rows={3}
            maxLength={500}
          />
          {teammateAgents.length > 0 && (
            <Select
              placeholder={t('team.assignToOptional', { defaultValue: 'Assign to (optional)' })}
              value={assignedAgent}
              onChange={setAssignedAgent}
              allowClear
            >
              {teammateAgents.map((agent) => (
                <Select.Option key={agent.slotId} value={agent.slotId}>
                  {agent.agentName}
                </Select.Option>
              ))}
            </Select>
          )}
        </div>
      </Modal>
    </div>
  );
};

export default TaskAssignmentPanel;