import type {MetadataRoute} from "next";
const siteUrl="https://kyrqenpro.vercel.app";
export default function sitemap():MetadataRoute.Sitemap {
 const routes:Array<{path:string;priority:number;changeFrequency:"weekly"|"monthly"}>=[
  {path:"/",priority:1,changeFrequency:"weekly"},
  {path:"/pricing",priority:.8,changeFrequency:"monthly"},
  {path:"/security",priority:.7,changeFrequency:"monthly"},
  {path:"/privacy",priority:.5,changeFrequency:"monthly"},
  {path:"/terms",priority:.5,changeFrequency:"monthly"},
  {path:"/dpa",priority:.5,changeFrequency:"monthly"},
  {path:"/docs",priority:.7,changeFrequency:"monthly"},
  {path:"/changelog",priority:.6,changeFrequency:"weekly"},
  {path:"/status",priority:.4,changeFrequency:"weekly"},
  {path:"/contact",priority:.6,changeFrequency:"monthly"}
 ];
 return routes.map(route=>({url:siteUrl+route.path,priority:route.priority,changeFrequency:route.changeFrequency}));
}
