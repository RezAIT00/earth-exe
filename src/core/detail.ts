// Hold the close-range transfers until the first playable aerial view. The
// distant meshes and low mips are already present. Entering street mode
// requests the scans immediately, even if the simulation clock is paused.
export class DetailStream {
  private release?:()=>void
  readonly ready=new Promise<void>(resolve=>{this.release=resolve})
  private readonly abort=new AbortController()
  private readonly buffers=new Map<string,Promise<ArrayBuffer>>()
  open(){
    this.release?.()
    this.release=undefined
  }
  // The same figure is used by two independently disposed systems.
  // Share the fetch, but each system builds its own skin, pose and material.
  read(url:string){
    let entry=this.buffers.get(url)
    if(!entry){
      entry=this.ready.then(async()=>{
        this.abort.signal.throwIfAborted()
        const response=await fetch(url,{signal:this.abort.signal})
        if(!response.ok)throw Error('Missing street asset '+url+' ('+response.status+')')
        return response.arrayBuffer()
      })
      this.buffers.set(url,entry)
    }
    return entry
  }
  dispose(){
    this.abort.abort()
    this.buffers.clear()
    this.open()
  }
}
