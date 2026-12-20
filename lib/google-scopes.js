// Google apps and the permissions (scopes) a user can tick on the Connect screen.
// Every scope URL below was checked against Google's published list:
// https://developers.google.com/identity/protocols/oauth2/scopes
// Pure data: safe to import from both server routes and client components.
const A = "https://www.googleapis.com/auth/";
const s = (name, label) => ({ scope: name.startsWith("https://") ? name : A + name, label });

export const GOOGLE_APPS = [
 {id:"drive",label:"Google Drive",words:"files storage folders",scopes:[
  s("drive","See, edit, create and delete all files"),
  s("drive.readonly","See and download all files"),
  s("drive.file","Only files this app creates or opens"),
  s("drive.metadata","See and edit file details (not contents)"),
  s("drive.metadata.readonly","See file details (not contents)"),
  s("drive.appdata","Its own hidden app data folder"),
  s("drive.photos.readonly","See photos and videos in Drive"),
 ]},
 {id:"gmail",label:"Gmail",words:"mail email inbox",scopes:[
  s("https://mail.google.com/","Full access: read, send and delete all mail"),
  s("gmail.readonly","Read all mail"),
  s("gmail.modify","Read, label and archive mail (no delete)"),
  s("gmail.compose","Create, read, update and send drafts and mail"),
  s("gmail.send","Send mail only"),
  s("gmail.insert","Add mail into the mailbox"),
  s("gmail.labels","See and edit labels"),
  s("gmail.metadata","See mail details (not the content)"),
  s("gmail.settings.basic","See and edit basic mail settings and filters"),
  s("gmail.settings.sharing","Manage sensitive mail settings (forwarding, delegates)"),
 ]},
 {id:"calendar",label:"Google Calendar",words:"events meetings schedule",scopes:[
  s("calendar","See, edit, share and delete calendars and events"),
  s("calendar.readonly","See calendars and events"),
  s("calendar.events","See and edit events on all calendars"),
  s("calendar.events.readonly","See events on all calendars"),
  s("calendar.calendarlist","See and edit the list of calendars"),
  s("calendar.calendarlist.readonly","See the list of calendars"),
  s("calendar.settings.readonly","See calendar settings"),
  s("calendar.freebusy","See whether you are free or busy"),
  s("calendar.app.created","Only calendars this app creates"),
 ]},
 {id:"docs",label:"Google Docs",words:"documents word writing",scopes:[
  s("documents","See, edit, create and delete documents"),
  s("documents.readonly","See documents"),
 ]},
 {id:"sheets",label:"Google Sheets",words:"spreadsheets excel tables",scopes:[
  s("spreadsheets","See, edit, create and delete spreadsheets"),
  s("spreadsheets.readonly","See spreadsheets"),
 ]},
 {id:"slides",label:"Google Slides",words:"presentations decks powerpoint",scopes:[
  s("presentations","See, edit, create and delete presentations"),
  s("presentations.readonly","See presentations"),
 ]},
 {id:"forms",label:"Google Forms",words:"surveys responses",scopes:[
  s("forms.body","See, edit, create and delete forms"),
  s("forms.body.readonly","See forms"),
  s("forms.responses.readonly","See form responses"),
 ]},
 {id:"tasks",label:"Google Tasks",words:"todo to-do list",scopes:[
  s("tasks","See, edit, create and delete tasks"),
  s("tasks.readonly","See tasks"),
 ]},
 {id:"contacts",label:"Contacts and profile",words:"people address book directory",scopes:[
  s("contacts","See, edit, download and delete contacts"),
  s("contacts.readonly","See and download contacts"),
  s("contacts.other.readonly","See \"other contacts\" (people you emailed)"),
  s("directory.readonly","See the organisation directory"),
  s("userinfo.profile","See your basic profile info"),
  s("user.emails.read","See all your email addresses"),
  s("user.phonenumbers.read","See your phone numbers"),
  s("user.addresses.read","See your addresses"),
  s("user.birthday.read","See your birthday"),
  s("user.gender.read","See your gender"),
  s("user.organization.read","See your organisations and job titles"),
 ]},
 {id:"youtube",label:"YouTube",words:"video channel playlist",scopes:[
  s("youtube","Manage your YouTube account"),
  s("youtube.readonly","See your YouTube account"),
  s("youtube.upload","Upload videos"),
  s("youtube.force-ssl","See, edit and delete your videos, ratings, comments and captions"),
  s("youtube.channel-memberships.creator","See your channel members and their level"),
 ]},
 {id:"analytics",label:"Google Analytics",words:"website traffic reports ga4",scopes:[
  s("analytics","See, edit, create and delete analytics data"),
  s("analytics.readonly","See analytics data"),
  s("analytics.edit","Edit analytics management entities"),
  s("analytics.manage.users","Manage analytics users and permissions"),
  s("analytics.manage.users.readonly","See analytics users and permissions"),
 ]},
 {id:"searchconsole",label:"Google Search Console",words:"seo webmasters sites search",scopes:[
  s("webmasters","See and manage Search Console data"),
  s("webmasters.readonly","See Search Console data"),
 ]},
 {id:"classroom",label:"Google Classroom",words:"school courses students teachers",scopes:[
  s("classroom.courses","Manage courses"),
  s("classroom.courses.readonly","See courses"),
  s("classroom.coursework.students","Manage coursework and grades for students"),
  s("classroom.coursework.students.readonly","See coursework and grades for students"),
  s("classroom.coursework.me","Manage your own coursework and submissions"),
  s("classroom.coursework.me.readonly","See your own coursework and grades"),
  s("classroom.rosters","Manage class rosters"),
  s("classroom.rosters.readonly","See class rosters"),
  s("classroom.announcements","Manage announcements"),
  s("classroom.announcements.readonly","See announcements"),
  s("classroom.topics","Manage topics"),
  s("classroom.topics.readonly","See topics"),
  s("classroom.courseworkmaterials","Manage course materials"),
  s("classroom.courseworkmaterials.readonly","See course materials"),
  s("classroom.student-submissions.students.readonly","See student submissions and grades"),
  s("classroom.student-submissions.me.readonly","See your own submissions and grades"),
  s("classroom.profile.emails","See email addresses of people in classes"),
  s("classroom.profile.photos","See photos of people in classes"),
 ]},
 {id:"chat",label:"Google Chat",words:"messages spaces rooms",scopes:[
  s("chat.spaces","Manage spaces"),
  s("chat.spaces.readonly","See spaces"),
  s("chat.spaces.create","Create spaces"),
  s("chat.messages","See, edit and delete messages"),
  s("chat.messages.create","Send messages"),
  s("chat.messages.readonly","See messages"),
  s("chat.messages.reactions","See, add and delete reactions"),
  s("chat.memberships","Manage space members"),
  s("chat.memberships.readonly","See space members"),
  s("chat.delete","Delete spaces and messages"),
 ]},
 {id:"meet",label:"Google Meet",words:"video calls meetings",scopes:[
  s("meetings.space.created","Create and manage meeting spaces this app creates"),
  s("meetings.space.readonly","See meeting spaces"),
  s("meetings.space.settings","See and edit meeting space settings"),
 ]},
 {id:"keep",label:"Google Keep",words:"notes",scopes:[
  s("keep","See, edit, create and delete notes"),
  s("keep.readonly","See notes"),
 ]},
 {id:"business",label:"Google Business Profile",words:"maps listing reviews my business",scopes:[
  s("business.manage","Manage your business listings"),
 ]},
 {id:"tagmanager",label:"Google Tag Manager",words:"tags containers gtm",scopes:[
  s("tagmanager.readonly","See accounts, containers and tags"),
  s("tagmanager.edit.containers","Edit containers"),
  s("tagmanager.edit.containerversions","Edit container versions"),
  s("tagmanager.delete.containers","Delete containers"),
  s("tagmanager.publish","Publish containers"),
  s("tagmanager.manage.accounts","Manage accounts and containers"),
  s("tagmanager.manage.users","Manage users"),
 ]},
 {id:"script",label:"Google Apps Script",words:"scripts macros automation",scopes:[
  s("script.projects","See, edit, create and delete script projects"),
  s("script.projects.readonly","See script projects"),
  s("script.deployments","Manage script deployments"),
  s("script.deployments.readonly","See script deployments"),
  s("script.metrics","See script metrics"),
  s("script.processes","See script processes"),
 ]},
 {id:"blogger",label:"Blogger",words:"blog posts",scopes:[
  s("blogger","See, edit, create and delete your blogs"),
  s("blogger.readonly","See your blogs"),
 ]},
 {id:"books",label:"Google Books",words:"library reading",scopes:[
  s("books","See, edit, create and delete your books"),
 ]},
 {id:"adsense",label:"Google AdSense",words:"ads earnings",scopes:[
  s("adsense","See, edit and delete your AdSense data"),
  s("adsense.readonly","See your AdSense data"),
 ]},
 {id:"admob",label:"Google AdMob",words:"ads apps earnings",scopes:[
  s("admob.readonly","See your AdMob data"),
  s("admob.report","See your AdMob reports"),
 ]},
 {id:"cloud",label:"Google Cloud (all services)",words:"compute bigquery storage firebase vertex gcp platform cloud run functions",scopes:[
  s("cloud-platform","See, edit, configure and delete your Google Cloud data"),
  s("cloud-platform.read-only","See your Google Cloud data"),
 ]},
];

// Kept for the server: every scope in the list above.
export const GOOGLE_ALL_SCOPES = GOOGLE_APPS.flatMap(a=>a.scopes.map(x=>x.scope));

// A scope the user pastes by hand. Google decides whether it really exists;
// this only keeps out text that cannot be a scope.
export const CUSTOM_SCOPE_PATTERN = /^https:\/\/[A-Za-z0-9.-]+\/[A-Za-z0-9._~\-/]*$/;
export const MAX_SCOPES = 40;

export function isCustomScope(value){
 return typeof value==="string" && value.length<=200 && CUSTOM_SCOPE_PATTERN.test(value);
}
