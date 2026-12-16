declare module "virtual:public-catalog" {
  import type { CatalogOffering } from "./catalogPlan";
  const offerings: CatalogOffering[];
  export default offerings;
}
