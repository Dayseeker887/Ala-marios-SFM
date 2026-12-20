-- Updated printed menu, preserving existing product IDs and order history.
begin;
insert into public.categories (id,name,position) values
  ('cat-1','Parrilla',0),
  ('cat-3','Smash burgers y sándwiches',1),
  ('cat-2','Burritos y tacos',2),
  ('cat-4','Yaroas',3),
  ('cat-6','Extras',4),
  ('cat-7','Para los pequeños',5),
  ('cat-5','Bebidas',6),
  ('cat-retired','Retirados del menú',999)
on conflict (id) do update set name=excluded.name,position=excluded.position;
insert into public.products (id,category_id,name,description,price,image,available,position) values
  ('plato-3','cat-1','El Filete Supremo','8 onzas de filete de res tierno, sellado a la parrilla, con queso mozzarella y pico de gallo, sobre papas aliñadas y salsa cítrica de la casa.',800,'images/filete-queso-papas.jpg',true,0),
  ('plato-1','cat-1','La Tabla','1 libra de alitas, chuleta, costillas y carne salada frita de cada una, 4 salchichas parrilleras, papas aliñadas fritas, pan a la parrilla y aderezo cítrico.',2300,'images/tabla-mixta.jpg',true,1),
  ('plato-2','cat-1','La Media Tabla','Media libra de alitas, chuleta, costillas y carne salada frita de cada una, 2 salchichas parrilleras, papas aliñadas fritas, pan a la parrilla y aderezo cítrico.',1300,'images/media-tabla.jpg',true,2),
  ('plato-6','cat-1','Alitas','4 alitas.',500,'images/alitas.jpg',true,3),
  ('plato-7','cat-1','Carne salada','Una libra.',400,'images/carne-salada.jpg',true,4),
  ('plato-5','cat-1','Costillas','Una libra.',700,'images/costillas.jpg',true,5),
  ('plato-8','cat-1','Salchichas','4 salchichas a la parrilla.',500,'images/salchichas.jpg',true,6),
  ('plato-4','cat-1','Chuleta','Una libra.',600,'images/chuleta.jpg',true,7),
  ('plato-19','cat-3','La Sencilla','Carne de res smash, queso mozzarella derretido, salsa dulce de la casa, tocino y cebolla en pan brioche. Incluye papas aliñadas.',350,'images/ref-sencilla.jpg',true,8),
  ('plato-15','cat-3','La Golosa del Barrio','Dos carnes de res smash, mozzarella, salsa dulce de la casa, tocino y cebolla caramelizados en BBQ, y pan brioche. Incluye papas aliñadas.',500,'images/hamburguesa-golosa.jpg',true,9),
  ('plato-16','cat-3','La Traviesa','Carne de res smash y pechuga de pollo a la plancha con mozzarella, salsa cítrica, lechuga y tomate picado en pan brioche. Incluye papas aliñadas.',600,'images/hamburguesa-traviesa.jpg',true,10),
  ('plato-18','cat-3','La Costiboss de A La Mario','Dos carnes de res smash de 4 oz cada una, mozzarella, costillas de cerdo horneadas al vino y glaseadas en BBQ, tocino, cebolla y salsa dulce de la casa. Incluye papas aliñadas.',700,'images/hamburguesa-costiboss.jpg',true,11),
  ('plato-25','cat-3','La Chimimeka','Pan de agua, costillas de cerdo al vino, repollo, cebolla, ajíes y tomate, compactados a la plancha en salsa inglesa. Incluye papas aliñadas.',400,'images/ref-chimimeka.jpg',true,12),
  ('plato-29','cat-3','Chimi Capitaleño','Pan de agua, 6 onzas de carne de res a la plancha sobre repollo salseado, tocino caramelizado, cebolla, tomate, ají y salsa de recaíto. Incluye papas aliñadas.',450,'logo-ala-mario.jpg',true,13),
  ('plato-21','cat-3','Lomillo y Pesto','Filete de res a la parrilla en tiras sobre lechuga, chimichurri y salsa cítrica en pan pesto. Incluye papas aliñadas.',700,'images/sandwich-lomillo.jpg',true,14),
  ('plato-30','cat-3','El Económico','Salchicha de hot dog hervida, repollo condimentado, kétchup, mayonesa y Doritos en pan tierno.',200,'logo-ala-mario.jpg',true,15),
  ('plato-13','cat-2','Pollón XL','Pechuga de pollo, papas aliñadas fritas, lechuga, tomate, salsa de la casa y queso mozzarella. Incluye papas aliñadas.',550,'images/ref-pollon.jpg',true,16),
  ('plato-14','cat-2','Burricharrón','Pork belly (chicharrón), guacamole, pico de gallo, queso y lechuga fresca. Incluye papas aliñadas.',600,'images/ref-burricharron.jpg',true,17),
  ('plato-10','cat-2','Los Prensao de Mario','Tres tacos de birria de res con picante opcional, mozzarella derretida, pico de gallo y salsa de birria extra.',450,'images/ref-prensao.jpg',true,18),
  ('plato-31','cat-2','Tacos de Chicharrón','Tres tacos de masa de trigo rellenos de chicharrón crujiente, guacamole, salsa de albahaca y pico de gallo.',500,'logo-ala-mario.jpg',true,19),
  ('plato-23','cat-4','Paparazzi','Papas aliñadas, salsa dulce de la casa, res molida, pollo desmenuzado, vegetales, guacamole, mozzarella y tocino crujiente.',600,'images/ref-paparazzi.jpg',true,20),
  ('plato-32','cat-4','Yaroa de pollo','Papas aliñadas, kétchup, mayonesa, pollo desmenuzado y mozzarella derretida.',550,'logo-ala-mario.jpg',true,21),
  ('plato-33','cat-4','Yaroa de res','Papas aliñadas, kétchup, mayonesa, carne de res molida y mozzarella derretida.',500,'logo-ala-mario.jpg',true,22),
  ('plato-34','cat-6','Papas con queso','',250,'logo-ala-mario.jpg',true,23),
  ('plato-9','cat-6','Extra de papas aliñadas','',100,'images/papas-alinadas.jpg',true,24),
  ('plato-35','cat-7','Pechuga de pollo a la parrilla con papas','',500,'logo-ala-mario.jpg',true,25),
  ('plato-26','cat-5','Refresco 12 oz','',75,'images/ref-refresco.jpg',true,26),
  ('plato-28','cat-5','Jugos naturales','',130,'images/ref-jugos.jpg',true,27),
  ('plato-36','cat-5','Agua','',50,'logo-ala-mario.jpg',true,28),
  ('plato-27','cat-5','Presidente pequeña','',180,'images/ref-presidente.jpg',true,29)
on conflict (id) do update set category_id=excluded.category_id,name=excluded.name,description=excluded.description,price=excluded.price,position=excluded.position;
update public.products set available=false,category_id='cat-retired' where id in ('plato-11','plato-12','plato-17','plato-20','plato-22','plato-24');
commit;
