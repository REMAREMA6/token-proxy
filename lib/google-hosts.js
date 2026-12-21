import { GOOGLE_APPS, GOOGLE_ALL_SCOPES } from "@/lib/google-scopes";

// Where each app's requests go. Hosts come from Google's own API list
// (each API's description file). Notes mark what that list does not settle.
export const GOOGLE_APP_HOSTS = {
 drive:{hosts:["www.googleapis.com"],note:"Uploads use the same host, under /upload/drive/v3/."},
 gmail:{hosts:["gmail.googleapis.com"]},
 calendar:{hosts:["www.googleapis.com","calendar-json.googleapis.com"],note:"Google's list names calendar-json.googleapis.com, while Google's request examples use www.googleapis.com/calendar/v3. Both are allowed; try www.googleapis.com first."},
 docs:{hosts:["docs.googleapis.com"]},
 sheets:{hosts:["sheets.googleapis.com"]},
 slides:{hosts:["slides.googleapis.com"]},
 forms:{hosts:["forms.googleapis.com"]},
 tasks:{hosts:["tasks.googleapis.com"]},
 contacts:{hosts:["people.googleapis.com"]},
 youtube:{hosts:["youtube.googleapis.com"]},
 analytics:{hosts:["analytics.googleapis.com","analyticsadmin.googleapis.com","analyticsdata.googleapis.com"]},
 searchconsole:{hosts:["searchconsole.googleapis.com"],note:"The older webmasters permissions are not in Google's API list, so their host is not confirmed. Only the Search Console API host is allowed."},
 classroom:{hosts:["classroom.googleapis.com"]},
 chat:{hosts:["chat.googleapis.com"]},
 meet:{hosts:["meet.googleapis.com"]},
 keep:{hosts:["keep.googleapis.com"]},
 business:{hosts:["mybusinessaccountmanagement.googleapis.com","mybusinessbusinessinformation.googleapis.com","businessprofileperformance.googleapis.com"]},
 tagmanager:{hosts:["tagmanager.googleapis.com"]},
 script:{hosts:["script.googleapis.com"]},
 blogger:{hosts:["blogger.googleapis.com"]},
 books:{hosts:["books.googleapis.com"]},
 adsense:{hosts:["adsense.googleapis.com"]},
 admob:{hosts:["admob.googleapis.com"]},
 cloud:{hosts:["storage.googleapis.com","bigquery.googleapis.com","cloudresourcemanager.googleapis.com"],note:"Google Cloud has many more services, each with its own host. Only Storage, BigQuery and Resource Manager are allowed here."},
};

// Permissions Google adds to every sign-in. They need no host.
const SIGN_IN_BASICS = new Set(["openid","email","https://www.googleapis.com/auth/userinfo.email"]);

// Turns the saved permission text (space separated, as Google granted it) into
// the apps, permissions and hosts a Google automation service may use.
export function googleAccessSummary(scopeText){
 const granted=[...new Set(String(scopeText||"").split(/\s+/).filter(Boolean))];
 const set=new Set(granted);
 const apps=[];
 for(const app of GOOGLE_APPS){
  const scopes=app.scopes.filter(x=>set.has(x.scope));
  if(!scopes.length)continue;
  const extra=GOOGLE_APP_HOSTS[app.id]||{hosts:[]};
  apps.push({id:app.id,label:app.label,scopes,hosts:extra.hosts,note:extra.note||""});
 }
 const known=new Set(GOOGLE_ALL_SCOPES);
 const other=granted.filter(x=>!known.has(x)&&!SIGN_IN_BASICS.has(x));
 const hosts=[...new Set(apps.flatMap(a=>a.hosts))].sort();
 return {apps,hosts,other};
}
