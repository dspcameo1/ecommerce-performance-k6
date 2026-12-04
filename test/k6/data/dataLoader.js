import { SharedArray } from 'k6/data';

// Carrega as massas uma única vez no init context (memória compartilhada entre VUs)
export const searchQueries = new SharedArray('search_queries', () =>
  JSON.parse(open('./searchQueries.json'))
);

export const seededUsers = new SharedArray('seeded_users', () =>
  JSON.parse(open('./seededUsers.json'))
);
