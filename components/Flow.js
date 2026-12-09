export default function Flow(){
 return <div className="flow">
  <div><small>Encrypted and stored</small><strong>Your token</strong></div>
  <div className="wire">service access</div>
  <div><small>Generates access for an agent</small><strong>Token proxy</strong></div>
  <div className="wire">allowed host</div>
  <div><small>Configured on each service</small><strong>The API</strong></div>
 </div>;
}
