const copyBib=document.querySelector('#copy-bib');
let clearStatus;
copyBib.addEventListener('click',async()=>{
 const source=document.querySelector('#bibtex');
 const label=copyBib.querySelector('span');
 try{
  await navigator.clipboard.writeText(source.textContent);
  label.textContent='Copied';
 }catch{
  const range=document.createRange();
  range.selectNodeContents(source);
  const sel=window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  label.textContent=document.execCommand('copy')?'Copied':'Text selected';
 }
 clearTimeout(clearStatus);
 clearStatus=setTimeout(()=>label.textContent='Copy BibTeX',2400);
});
