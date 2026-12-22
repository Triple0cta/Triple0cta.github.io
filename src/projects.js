/** Every case study: the ones from the CV in data.js, then those added in content/case-studies/. */
import { projects } from './data.js';
import { moreProjects } from './content.js';

export const allProjects = [...projects, ...moreProjects];
