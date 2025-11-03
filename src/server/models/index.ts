// Export interfaces and collection getters
export {
  type IUser,
  getUserCollection,
  ensureUserIndexes
} from './user.model';

export {
  type IAccount,
  getAccountCollection,
  ensureAccountIndexes
} from './account.model';

export {
  type ISession,
  getSessionCollection,
  ensureSessionIndexes
} from './session.model';

export {
  type IVerificationToken,
  getVerificationTokenCollection,
  ensureVerificationTokenIndexes
} from './verification-token.model';

export {
  type IRecipe,
  getRecipeCollection,
  ensureRecipeIndexes
} from './recipe.model';
