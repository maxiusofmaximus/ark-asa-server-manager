import SettingRow from '../../components/SettingRow'
import { useConfigUpdate } from '../../hooks/useConfigUpdate'
import type { ServerConfig } from '../../types'

export default function useGeneralRows(config: ServerConfig) {
  const identity = useConfigUpdate('identification')
  const network = useConfigUpdate('network')
  const game = useConfigUpdate('gameplay')
  const id = config.identification
  return [
    <SettingRow key="name" testId="arks-server-name" label="Server Name" type="copyable"
      value={id.session_name} onChange={v => identity('session_name', v)} />,
    <SettingRow key="pass" testId="arks-server-password" label="Server Password" type="secret"
      value={id.server_password} onChange={v => identity('server_password', v)} />,
    <SettingRow key="admin" testId="arks-admin-password" label="Admin Password" type="secret"
      value={id.admin_password} onChange={v => identity('admin_password', v)} />,
    <SettingRow key="motd" testId="arks-motd" label="MOTD" type="text"
      value={id.server_message_of_the_day} onChange={v => identity('server_message_of_the_day', v)} />,
    <SettingRow key="max" testId="arks-max-players" label="Max Players" type="number" min={1} step={1}
      value={config.gameplay.max_players} onChange={v => game('max_players', v)} />,
    ...(['port', 'query_port', 'rcon_port'] as const).map((key, i) => {
      const label = ['Game Port', 'Query Port', 'RCON Port'][i]
      return <SettingRow key={key} testId={'arks-' + label.toLowerCase().replace(' ', '-')}
        label={label} type="number" min={1024} max={65535} step={1}
        value={config.network[key]} onChange={v => network(key, v)} />
    }),
    <SettingRow key="pve" testId="arks-mode" label="PVE Mode" type="boolean"
      value={config.gameplay.server_pve} onChange={v => game('server_pve', v)} />,
  ]
}
