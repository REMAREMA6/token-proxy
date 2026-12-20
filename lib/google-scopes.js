// Google permissions a user can tick on the Connect screen.
// Pure data: safe to import from both server routes and client components.
export const GOOGLE_SCOPE_GROUPS = [
 {id:"drive",label:"Google Drive",scopes:[
  {scope:"https://www.googleapis.com/auth/drive",label:"See, edit, create and delete all files"},
  {scope:"https://www.googleapis.com/auth/drive.readonly",label:"See and download all files"},
  {scope:"https://www.googleapis.com/auth/drive.file",label:"Only files this app creates or opens"},
 ]},
 {id:"gmail",label:"Gmail",scopes:[
  {scope:"https://mail.google.com/",label:"Full access: read, send and delete all mail"},
  {scope:"https://www.googleapis.com/auth/gmail.readonly",label:"Read all mail"},
  {scope:"https://www.googleapis.com/auth/gmail.modify",label:"Read, label and archive mail (no delete)"},
  {scope:"https://www.googleapis.com/auth/gmail.compose",label:"Create and send drafts and mail"},
  {scope:"https://www.googleapis.com/auth/gmail.send",label:"Send mail only"},
 ]},
 {id:"calendar",label:"Google Calendar",scopes:[
  {scope:"https://www.googleapis.com/auth/calendar",label:"See, edit, share and delete calendars and events"},
  {scope:"https://www.googleapis.com/auth/calendar.readonly",label:"See calendars and events"},
 ]},
 {id:"docs",label:"Google Docs",scopes:[
  {scope:"https://www.googleapis.com/auth/documents",label:"See, edit, create and delete documents"},
  {scope:"https://www.googleapis.com/auth/documents.readonly",label:"See documents"},
 ]},
 {id:"sheets",label:"Google Sheets",scopes:[
  {scope:"https://www.googleapis.com/auth/spreadsheets",label:"See, edit, create and delete spreadsheets"},
  {scope:"https://www.googleapis.com/auth/spreadsheets.readonly",label:"See spreadsheets"},
 ]},
 {id:"slides",label:"Google Slides",scopes:[
  {scope:"https://www.googleapis.com/auth/presentations",label:"See, edit, create and delete presentations"},
  {scope:"https://www.googleapis.com/auth/presentations.readonly",label:"See presentations"},
 ]},
 {id:"tasks",label:"Google Tasks",scopes:[
  {scope:"https://www.googleapis.com/auth/tasks",label:"See, edit, create and delete tasks"},
  {scope:"https://www.googleapis.com/auth/tasks.readonly",label:"See tasks"},
 ]},
 {id:"contacts",label:"Contacts",scopes:[
  {scope:"https://www.googleapis.com/auth/contacts",label:"See, edit, download and delete contacts"},
  {scope:"https://www.googleapis.com/auth/contacts.readonly",label:"See and download contacts"},
 ]},
 {id:"forms",label:"Google Forms",scopes:[
  {scope:"https://www.googleapis.com/auth/forms.body",label:"See, edit, create and delete forms"},
  {scope:"https://www.googleapis.com/auth/forms.responses.readonly",label:"See form responses"},
 ]},
 {id:"youtube",label:"YouTube",scopes:[
  {scope:"https://www.googleapis.com/auth/youtube",label:"Manage your YouTube account"},
  {scope:"https://www.googleapis.com/auth/youtube.readonly",label:"See your YouTube account"},
  {scope:"https://www.googleapis.com/auth/youtube.upload",label:"Upload videos"},
 ]},
];

export const GOOGLE_ALL_SCOPES = GOOGLE_SCOPE_GROUPS.flatMap(g=>g.scopes.map(s=>s.scope));
