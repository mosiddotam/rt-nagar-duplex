(async()=>{
  const status=document.getElementById("entry-status"),base=document.baseURI;
  try{
    const response=await fetch(new URL("index.html",base),{cache:"no-cache"});
    if(!response.ok)throw Error("Building page returned HTTP "+response.status);
    const html=await response.text();
    if(html.split("<head>").length!==2)throw Error("Building page has no unique head");
    const element=document.createElement("base");element.href=base;
    document.open();
    document.write(html.replace("<head>","<head>"+element.outerHTML));
    document.close();
  }catch(error){
    console.error("The building could not open.",error);
    status.textContent="The building could not open. Please reload. "+error.message;
  }
})();
