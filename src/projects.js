/** Every case study: the ones added in content/case-studies/, then those from the CV in data.js. */
import { inOrder } from './data.js';
import { moreProjects } from './content.js';

export const allProjects = inOrder(moreProjects);
