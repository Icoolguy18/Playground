import torch
from torch import nn


class MLP(nn.Module):
    def __init__(self):
        super().__init__()
        self.linear_1 = nn.Linear(in_features=784, out_features=128)
        self.dropout_1 = nn.Dropout(p=0.2)
        self.linear_2 = nn.Linear(in_features=128, out_features=10)
        self.softmax_1 = nn.Softmax(dim=1)

    def forward(self, input_1):
        linear_1 = self.linear_1(input_1)
        linear_1 = torch.relu(linear_1)
        dropout_1 = self.dropout_1(linear_1)
        linear_2 = self.linear_2(dropout_1)
        softmax_1 = self.softmax_1(linear_2)
        return softmax_1
