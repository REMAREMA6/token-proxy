import Link from "next/link";
import {when} from "@/lib/format";

export default function LogTable({logs,showProxy=false}){
 return <div className="table-wrap"><table className="stack"><thead><tr><th>Time</th>{showProxy?<th>Proxy</th>:null}<th>Method</th><th>Path</th><th>Status</th></tr></thead><tbody>
  {logs.map((l,i)=><tr key={i}><td className="muted full">{when(l.created_at)}</td>{showProxy?<td><Link href={`/proxies/${l.proxy_id}`}>{l.name}</Link></td>:null}<td><code>{l.method}</code></td><td><code>{l.path}</code></td><td><span className={"pill"+(l.status>=400?" bad":"")}>{l.status}</span></td></tr>)}
 </tbody></table></div>;
}
