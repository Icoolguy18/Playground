import keras
from keras import layers

input_1 = keras.Input(shape=(784,))
linear_1 = layers.Dense(units=128, activation="relu")(input_1)
dropout_1 = layers.Dropout(rate=0.2)(linear_1)
linear_2 = layers.Dense(units=10)(dropout_1)
softmax_1 = layers.Softmax(axis=-1)(linear_2)

model = keras.Model(inputs=input_1, outputs=softmax_1, name="MLP")
