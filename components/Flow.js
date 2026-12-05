export default function Flow(){
 return <div className="flow">
  <div><small>Holds only a proxy key</small><strong>AI agent</strong></div>
  <div className="wire">proxy key</div>
  <div><small>Swaps the key on the server</small><strong>Token proxy</strong></div>
  <div className="wire">real token</div>
  <div><small>Locked to one host</small><strong>The API</strong></div>
 </div>;
}
