/** A single author credit, independent of the member's saved appearance. */
export default function ProjectAuthor({operator=false}:{operator?:boolean}){
  return <div className="project-author">
    <span className="project-author-signature" aria-hidden="true"/>
    <div className="project-author-info">
      <strong>Radek Pešák</strong>
      <small>{operator?"Zakladatel, autor a provozovatel projektu":"Zakladatel a autor projektu"}</small>
    </div>
  </div>;
}
