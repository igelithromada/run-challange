export function gpxFilename(name:string):string{
 const safe=name.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-zA-Z0-9_-]+/g,"-").replace(/^-+|-+$/g,"").slice(0,80);
 return (safe||"trasa")+".gpx";
}
export function gpxDownloadUrl(url:string,name:string){return "/api/routes/gpx?"+new URLSearchParams({url,download:gpxFilename(name)}).toString();}
